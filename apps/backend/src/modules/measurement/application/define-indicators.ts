import { randomUUID } from 'node:crypto';
import { defineIndicatorsResponseSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Indicator } from '../domain/entities/indicator.js';
import type { IndicatorCriterion } from '../domain/entities/indicator-criterion.js';
import { IndicatorAttributeNotAllowedError } from '../domain/errors/indicator-errors.js';
import { InstrumentNotFoundError } from '../domain/errors/instrument-errors.js';
import {
  planGroupedMapping,
  planIndicatorChanges,
  planOneToOneMapping,
} from '../domain/policies/indicator-mapping.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentAttributeReader } from '../domain/ports/instrument-attribute-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { assertInstrumentContentEditable } from '../domain/value-objects/instrument-status.js';
import type { DefineIndicatorsCommand, DefineIndicatorsResult } from './define-indicators.types.js';
import { buildIndicatorMappingDto } from './indicator-mapping-dto.js';

export interface DefineIndicatorsDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly attributeReader: InstrumentAttributeReader;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly generateId?: () => string;
}

function summarizeIndicatorsForAudit(
  indicators: readonly Indicator[],
  links: readonly IndicatorCriterion[],
) {
  const criterionIdsByIndicator = new Map<string, string[]>();
  for (const link of links) {
    const list = criterionIdsByIndicator.get(link.indicatorId) ?? [];
    list.push(link.criterionId);
    criterionIdsByIndicator.set(link.indicatorId, list);
  }

  return [...indicators]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((indicator) => ({
      code: indicator.code,
      attributeId: indicator.attributeId,
      calculationMode: indicator.calculationMode,
      criterionIds: [...(criterionIdsByIndicator.get(indicator.id) ?? [])].sort(),
    }));
}

/**
 * Define o actualiza el mapeo de criterios a indicadores del AG de un instrumento editable
 * y audita antes y después en la misma transacción (RF-056, CA1, CA2, RS-020).
 */
export class DefineIndicatorsUseCase {
  private readonly generateId: () => string;

  constructor(private readonly deps: DefineIndicatorsDependencies) {
    this.generateId = deps.generateId ?? randomUUID;
  }

  async execute(command: DefineIndicatorsCommand): Promise<DefineIndicatorsResult> {
    return this.deps.unitOfWork.run(async () => {
      const instrument = await this.deps.instrumentRepository.findByIdForUpdate(
        command.instrumentId,
      );

      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: command.actorId,
        permission: 'instrumento.editar',
        resource: {
          type: 'COURSE_OFFERING',
          id: instrument?.courseOfferingId ?? command.instrumentId,
        },
      });

      if (!instrument) {
        throw new InstrumentNotFoundError(command.instrumentId);
      }

      assertInstrumentContentEditable(instrument);

      const [criteria, levels, currentIndicators, currentLinks, availableAttributes] =
        await Promise.all([
          this.deps.criterionRepository.listByInstrument(instrument.id),
          this.deps.levelRepository.listByInstrument(instrument.id),
          this.deps.indicatorRepository.listByInstrument(instrument.id),
          this.deps.indicatorCriterionRepository.listByInstrument(instrument.id),
          this.deps.attributeReader.listCourseAttributes(instrument.courseOfferingId!),
        ]);

      if (!availableAttributes.some((attr) => attr.id === command.input.attributeId)) {
        throw new IndicatorAttributeNotAllowedError(command.input.attributeId);
      }

      const planned =
        command.input.mode === 'ONE_TO_ONE'
          ? planOneToOneMapping(criteria)
          : planGroupedMapping({
              criteria,
              groups: command.input.indicators,
            });

      const calculationMode =
        command.input.mode === 'ONE_TO_ONE' ? 'SUM' : command.input.calculationMode;

      const plan = planIndicatorChanges({
        currentIndicators,
        currentLinks,
        planned,
        attributeId: command.input.attributeId,
        calculationMode,
        generateId: this.generateId,
      });

      if (!plan.changed) {
        return defineIndicatorsResponseSchema.parse({
          mapping: buildIndicatorMappingDto({
            criteria,
            levels,
            indicators: currentIndicators,
            links: currentLinks,
            availableAttributes,
          }),
          changed: false,
        });
      }

      const savedIndicators = await this.deps.indicatorRepository.applyChanges({
        instrumentId: instrument.id,
        upserts: plan.upserts,
        deleteIds: plan.deleteIds,
      });

      const savedLinks = await this.deps.indicatorCriterionRepository.replaceForIndicators({
        indicatorIds: savedIndicators.map((indicator) => indicator.id),
        links: plan.links,
      });

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'Instrument',
        entityId: instrument.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: {
          indicators: summarizeIndicatorsForAudit(currentIndicators, currentLinks),
        },
        after: {
          indicators: summarizeIndicatorsForAudit(savedIndicators, savedLinks),
        },
      });

      return defineIndicatorsResponseSchema.parse({
        mapping: buildIndicatorMappingDto({
          criteria,
          levels,
          indicators: savedIndicators,
          links: savedLinks,
          availableAttributes,
        }),
        changed: true,
      });
    });
  }
}
