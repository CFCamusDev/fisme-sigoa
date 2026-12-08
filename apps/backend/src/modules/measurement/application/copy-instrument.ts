import { randomUUID } from 'node:crypto';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import { isExampleInstrument } from '../domain/entities/instrument.js';
import {
  InstrumentCourseOfferingNotAssignedError,
  InstrumentCourseOfferingNotFoundError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import { planInstrumentCopy } from '../domain/policies/instrument-copy.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { CopyInstrumentCommand, CopyInstrumentResult } from './copy-instrument.types.js';
import { buildInstrumentDto } from './instrument-dto.js';

export interface CopyInstrumentDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly courseReader: InstrumentCourseReader;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly generateId?: () => string;
}

/**
 * Copia un instrumento de ejemplo o una versión anterior aprobada/obsoleta hacia un curso
 * asignado en estado Borrador y audita en la misma transacción (RF-055, CA2, RS-051, RS-020).
 */
export class CopyInstrumentUseCase {
  private readonly generateId: () => string;

  constructor(private readonly deps: CopyInstrumentDependencies) {
    this.generateId = deps.generateId ?? randomUUID;
  }

  async execute(command: CopyInstrumentCommand): Promise<CopyInstrumentResult> {
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'instrumento.editar',
      resource: { type: 'COURSE_OFFERING', id: command.courseOfferingId },
    });

    return this.deps.unitOfWork.run(async () => {
      const targetOffering = await this.deps.courseReader.findCourseOffering(
        command.courseOfferingId,
      );
      if (!targetOffering) {
        throw new InstrumentCourseOfferingNotFoundError(command.courseOfferingId);
      }

      if (!targetOffering.teacherId) {
        throw new InstrumentCourseOfferingNotAssignedError(command.courseOfferingId);
      }

      const source = await this.deps.instrumentRepository.findById(command.sourceInstrumentId);
      if (!source) {
        throw new InstrumentNotFoundError(command.sourceInstrumentId);
      }

      let sourceCourseId: string | null = null;
      if (!isExampleInstrument(source)) {
        const sourceOfferingId = source.courseOfferingId!;
        await this.deps.permissionChecker.assertAllowedOnResource({
          actorId: command.actorId,
          permission: 'instrumento.ver',
          resource: { type: 'COURSE_OFFERING', id: sourceOfferingId },
        });
        const sourceOffering = await this.deps.courseReader.findCourseOffering(sourceOfferingId);
        sourceCourseId = sourceOffering?.courseId ?? null;
      }

      const [sourceCriteria, sourceLevels] = await Promise.all([
        this.deps.criterionRepository.listByInstrument(source.id),
        this.deps.levelRepository.listByInstrument(source.id),
      ]);

      const plan = planInstrumentCopy({
        source,
        sourceCourseId,
        targetCourseId: targetOffering.courseId,
        title: command.title,
        criteria: sourceCriteria,
        levels: sourceLevels,
        generateId: this.generateId,
      });

      const created = await this.deps.instrumentRepository.create({
        courseOfferingId: targetOffering.id,
        type: plan.type,
        title: plan.title,
        version: plan.version,
        maxScore: plan.maxScore,
        sourceInstrumentId: plan.sourceInstrumentId,
        createdBy: command.actorId,
      });

      let savedCriteria: readonly InstrumentCriterion[] = [];
      let savedLevels: readonly CriterionLevel[] = [];

      if (plan.criteria.length > 0) {
        savedCriteria = await this.deps.criterionRepository.applyChanges({
          instrumentId: created.id,
          upserts: plan.criteria.map((criterion) => ({
            id: criterion.id,
            order: criterion.order,
            description: criterion.description,
          })),
          deleteIds: [],
        });

        savedLevels = await this.deps.levelRepository.replaceForCriteria({
          criterionIds: savedCriteria.map((criterion) => criterion.id),
          levels: plan.levels,
        });
      }

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'Instrument',
        entityId: created.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          courseOfferingId: created.courseOfferingId,
          sourceInstrumentId: created.sourceInstrumentId,
          type: created.type,
          title: created.title,
          version: created.version,
          status: created.status,
          maxScore: created.maxScore,
        },
      });

      return {
        instrument: buildInstrumentDto({
          instrument: created,
          criteria: savedCriteria,
          levels: savedLevels,
        }),
      };
    });
  }
}
