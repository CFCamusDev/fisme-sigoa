import type { EnrollmentDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { EnrollmentNotFoundError } from '../domain/errors/enrollment-not-found-error.js';
import { resolveEnrollmentStatusTransition } from '../domain/policies/enrollment-status.js';
import type { EnrollmentRepository, StudyPlanPermissionChecker } from '../domain/ports/index.js';
import type { ChangeEnrollmentStatusCommand } from './change-enrollment-status.types.js';
import { buildEnrollmentDto, snapshotEnrollment } from './enrollment-dto.js';

export interface ChangeEnrollmentStatusDependencies {
  readonly enrollmentRepository: EnrollmentRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Changes an enrollment's status (ACTIVE <-> DISABLED) idempotently under row lock and
 * audits state transitions in the same transaction (HU-052, RF-052, RS-020).
 */
export class ChangeEnrollmentStatusUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ChangeEnrollmentStatusDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ChangeEnrollmentStatusCommand): Promise<EnrollmentDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const existing = await this.deps.enrollmentRepository.findByIdForUpdate(command.enrollmentId);
      if (!existing) {
        throw new EnrollmentNotFoundError(command.enrollmentId);
      }

      const transition = resolveEnrollmentStatusTransition(existing.status, command.status);
      if (!transition.changed) {
        return buildEnrollmentDto(existing);
      }

      const updated = await this.deps.enrollmentRepository.updateStatus({
        id: existing.id,
        status: transition.nextStatus,
        actorId: command.actorId,
        now: this.clock(),
      });

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'Enrollment',
        entityId: updated.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: snapshotEnrollment(existing),
        after: snapshotEnrollment(updated),
      });

      return buildEnrollmentDto(updated);
    });
  }
}
