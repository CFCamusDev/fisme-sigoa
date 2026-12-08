import { instrumentTransitionResponseSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import {
  InstrumentNotFoundError,
  InstrumentNotSubmittableError,
  InvalidInstrumentCriteriaError,
  InvalidInstrumentTransitionError,
} from '../domain/errors/instrument-errors.js';
import {
  findUnmappedCriteria,
  isIndicatorMappingComplete,
} from '../domain/policies/indicator-mapping.js';
import { validateInstrumentCriteria } from '../domain/policies/instrument-scoring.js';
import { assertInstrumentSubmittable } from '../domain/policies/instrument-transitions.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { SubmitInstrumentCommand, SubmitInstrumentResult } from './submit-instrument.types.js';

export interface SubmitInstrumentDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Envía un instrumento editable a aprobación tras validar criterios e indicadores
 * y audita la transición en la misma transacción (RF-057, LS 5.10, RS-020).
 */
export class SubmitInstrumentUseCase {
  constructor(private readonly deps: SubmitInstrumentDependencies) {}

  async execute(command: SubmitInstrumentCommand): Promise<SubmitInstrumentResult> {
    return this.deps.unitOfWork.run(async () => {
      const instrument = await this.deps.instrumentRepository.findByIdForUpdate(
        command.instrumentId,
      );

      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: command.actorId,
        permission: 'instrumento.enviar',
        resource: {
          type: 'COURSE_OFFERING',
          id: instrument?.courseOfferingId ?? command.instrumentId,
        },
      });

      if (!instrument) {
        throw new InstrumentNotFoundError(command.instrumentId);
      }

      assertInstrumentSubmittable(instrument);

      const [criteria, levels, indicators, links] = await Promise.all([
        this.deps.criterionRepository.listByInstrument(instrument.id),
        this.deps.levelRepository.listByInstrument(instrument.id),
        this.deps.indicatorRepository.listByInstrument(instrument.id),
        this.deps.indicatorCriterionRepository.listByInstrument(instrument.id),
      ]);

      const levelsByCriterion = new Map<string, CriterionLevel[]>();
      for (const level of levels) {
        const list = levelsByCriterion.get(level.criterionId) ?? [];
        list.push(level);
        levelsByCriterion.set(level.criterionId, list);
      }

      const orderedCriteria = [...criteria]
        .sort((a, b) => a.order - b.order)
        .map((criterion) => ({
          id: criterion.id,
          order: criterion.order,
          description: criterion.description,
          levels: [...(levelsByCriterion.get(criterion.id) ?? [])].sort(
            (a, b) => a.order - b.order,
          ),
        }));

      const reasons: string[] = [];
      try {
        validateInstrumentCriteria(instrument.type, orderedCriteria);
      } catch (error) {
        if (error instanceof InvalidInstrumentCriteriaError) {
          reasons.push(error.message);
        } else {
          throw error;
        }
      }

      const unmapped = findUnmappedCriteria({ criteria: orderedCriteria, links });
      if (unmapped.length > 0) {
        reasons.push(
          unmapped.length === 1
            ? 'Faltan indicadores para 1 criterio.'
            : `Faltan indicadores para ${unmapped.length} criterios.`,
        );
      } else if (
        orderedCriteria.length > 0 &&
        !isIndicatorMappingComplete({ criteria: orderedCriteria, indicators, links })
      ) {
        reasons.push('El mapeo de indicadores del instrumento está incompleto.');
      }

      if (reasons.length > 0) {
        throw new InstrumentNotSubmittableError(reasons);
      }

      const updated = await this.deps.instrumentRepository.transitionStatus({
        id: instrument.id,
        from: instrument.status,
        to: 'PENDING_APPROVAL',
        updatedBy: command.actorId,
      });

      if (!updated) {
        throw new InvalidInstrumentTransitionError(instrument.status, 'PENDING_APPROVAL');
      }

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: instrument.id,
        before: { status: instrument.status },
        after: { status: updated.status },
        actor: command.actorId,
      });

      return instrumentTransitionResponseSchema.parse({
        id: updated.id,
        status: updated.status,
        version: updated.version,
        updatedAt: updated.updatedAt.toISOString(),
        observation: null,
      });
    });
  }
}
