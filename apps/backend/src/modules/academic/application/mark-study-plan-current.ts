import type { StudyPlanDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { StudyPlanNotFoundError, StudyPlanProgramNotFoundError } from '../domain/errors/index.js';
import { planPromotion } from '../domain/policies/study-plan-currency.js';
import type {
  StudyPlanPermissionChecker,
  StudyPlanProgramResolver,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import type { MarkStudyPlanCurrentCommand } from './mark-study-plan-current.types.js';
import { buildStudyPlanDto } from './study-plan-dto.js';

export interface MarkStudyPlanCurrentDependencies {
  readonly studyPlanRepository: StudyPlanRepository;
  readonly programResolver: StudyPlanProgramResolver;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Promueve un plan de estudios a vigente y degrada a histórico el vigente previo
 * dentro de la misma transacción auditada; es idempotente si ya está vigente
 * (HU-049, RF-049, RS-002, RS-020).
 */
export class MarkStudyPlanCurrentUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: MarkStudyPlanCurrentDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: MarkStudyPlanCurrentCommand): Promise<StudyPlanDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const programId = await this.deps.programResolver.getCurrentProgramId();
      if (!programId) {
        throw new StudyPlanProgramNotFoundError();
      }

      await this.deps.studyPlanRepository.lockProgram(programId);

      const target = await this.deps.studyPlanRepository.findByIdForUpdate(command.studyPlanId);
      if (!target || target.programId !== programId) {
        throw new StudyPlanNotFoundError(command.studyPlanId);
      }

      const existing = await this.deps.studyPlanRepository.listByProgram(programId);
      const { promote, demote } = planPromotion({ target, existing });

      if (!promote) {
        return buildStudyPlanDto(target);
      }

      const now = this.clock();

      if (demote) {
        const demoted = await this.deps.studyPlanRepository.setStatus({
          id: demote.id,
          status: 'HISTORICAL',
          actorId: command.actorId,
          now,
        });

        await this.deps.auditLogger.log({
          action: 'STATE_CHANGE',
          entity: 'StudyPlan',
          entityId: demoted.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: { status: demote.status },
          after: { status: demoted.status },
        });
      }

      const promoted = await this.deps.studyPlanRepository.setStatus({
        id: promote.id,
        status: 'CURRENT',
        actorId: command.actorId,
        now,
      });

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'StudyPlan',
        entityId: promoted.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { status: promote.status },
        after: { status: promoted.status },
      });

      return buildStudyPlanDto(promoted);
    });
  }
}
