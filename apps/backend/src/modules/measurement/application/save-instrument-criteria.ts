import { randomUUID } from 'node:crypto';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import { InstrumentNotFoundError } from '../domain/errors/instrument-errors.js';
import {
  calculateInstrumentMaxScore,
  validateInstrumentCriteria,
} from '../domain/policies/instrument-scoring.js';
import { planInstrumentCriteriaChanges } from '../domain/policies/plan-instrument-criteria-changes.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { assertInstrumentContentEditable } from '../domain/value-objects/instrument-status.js';
import { buildInstrumentDto } from './instrument-dto.js';
import type {
  SaveInstrumentCriteriaCommand,
  SaveInstrumentCriteriaResult,
} from './save-instrument-criteria.types.js';

export interface SaveInstrumentCriteriaDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly generateId?: () => string;
}

function summarizeCriteriaForAudit(
  criteria: readonly InstrumentCriterion[],
  levels: readonly CriterionLevel[],
) {
  const levelsByCriterion = new Map<string, CriterionLevel[]>();
  for (const level of levels) {
    const list = levelsByCriterion.get(level.criterionId) ?? [];
    list.push(level);
    levelsByCriterion.set(level.criterionId, list);
  }

  return [...criteria]
    .sort((a, b) => a.order - b.order)
    .map((criterion) => ({
      id: criterion.id,
      order: criterion.order,
      description: criterion.description,
      levels: [...(levelsByCriterion.get(criterion.id) ?? [])]
        .sort((a, b) => a.order - b.order)
        .map((level) => ({
          order: level.order,
          label: level.label,
          descriptor: level.descriptor,
          score: level.score,
        })),
    }));
}

/**
 * Reemplaza los criterios y niveles de un instrumento editable, recalcula su puntaje máximo
 * y audita antes y después en la misma transacción (RF-055, CA1, CA3, RS-020).
 */
export class SaveInstrumentCriteriaUseCase {
  private readonly generateId: () => string;

  constructor(private readonly deps: SaveInstrumentCriteriaDependencies) {
    this.generateId = deps.generateId ?? randomUUID;
  }

  async execute(command: SaveInstrumentCriteriaCommand): Promise<SaveInstrumentCriteriaResult> {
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
      validateInstrumentCriteria(instrument.type, command.criteria);

      const [currentCriteria, currentLevels] = await Promise.all([
        this.deps.criterionRepository.listByInstrument(instrument.id),
        this.deps.levelRepository.listByInstrument(instrument.id),
      ]);

      const plan = planInstrumentCriteriaChanges({
        currentCriteria,
        currentLevels,
        inputCriteria: command.criteria,
        generateId: this.generateId,
      });

      if (!plan.changed) {
        return {
          instrument: buildInstrumentDto({
            instrument,
            criteria: currentCriteria,
            levels: currentLevels,
          }),
          changed: false,
        };
      }

      const savedCriteria = await this.deps.criterionRepository.applyChanges({
        instrumentId: instrument.id,
        upserts: plan.upserts,
        deleteIds: plan.deleteIds,
      });

      const savedLevels = await this.deps.levelRepository.replaceForCriteria({
        criterionIds: savedCriteria.map((criterion) => criterion.id),
        levels: plan.levels,
      });

      const maxScore = calculateInstrumentMaxScore(command.criteria);
      const updatedInstrument =
        (await this.deps.instrumentRepository.updateMaxScore({
          id: instrument.id,
          maxScore,
          updatedBy: command.actorId,
        })) ?? instrument;

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'Instrument',
        entityId: instrument.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: {
          maxScore: instrument.maxScore,
          criteria: summarizeCriteriaForAudit(currentCriteria, currentLevels),
        },
        after: {
          maxScore,
          criteria: summarizeCriteriaForAudit(savedCriteria, savedLevels),
        },
      });

      return {
        instrument: buildInstrumentDto({
          instrument: updatedInstrument,
          criteria: savedCriteria,
          levels: savedLevels,
        }),
        changed: true,
      };
    });
  }
}
