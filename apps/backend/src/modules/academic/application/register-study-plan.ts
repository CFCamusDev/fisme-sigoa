import type { StudyPlanDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { StudyPlanProgramNotFoundError } from '../domain/errors/study-plan-program-not-found-error.js';
import {
  assertUniquePlan,
  resolveRegistrationStatus,
} from '../domain/policies/study-plan-currency.js';
import type {
  StudyPlanPermissionChecker,
  StudyPlanProgramResolver,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import type { RegisterStudyPlanCommand } from './register-study-plan.types.js';
import { buildStudyPlanDto, snapshotStudyPlan } from './study-plan-dto.js';

export interface RegisterStudyPlanDependencies {
  readonly studyPlanRepository: StudyPlanRepository;
  readonly programResolver: StudyPlanProgramResolver;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Registra un nuevo plan de estudios versionado y, si corresponde, degrada a histórico
 * el plan vigente previo dentro de la misma transacción auditada (HU-049, RF-049, RS-002, RS-020).
 */
export class RegisterStudyPlanUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: RegisterStudyPlanDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: RegisterStudyPlanCommand): Promise<StudyPlanDto> {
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

      const existing = await this.deps.studyPlanRepository.listByProgram(programId);
      assertUniquePlan({
        curriculumNumber: command.curriculumNumber,
        version: command.version,
        existing,
      });

      const { status, demote } = resolveRegistrationStatus({
        makeCurrent: command.makeCurrent,
        existing,
      });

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

      const created = await this.deps.studyPlanRepository.create({
        programId,
        curriculumNumber: command.curriculumNumber,
        version: command.version,
        status,
        actorId: command.actorId,
        now,
      });

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'StudyPlan',
        entityId: created.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: snapshotStudyPlan(created),
      });

      return buildStudyPlanDto(created);
    });
  }
}
