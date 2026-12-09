import type { CourseOfferingDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { CourseOfferingNotFoundError } from '../domain/errors/course-offering-not-found-error.js';
import { TeacherNotAssignableError } from '../domain/errors/teacher-not-assignable-error.js';
import type {
  CourseOfferingRepository,
  StudyPlanPermissionChecker,
  TeacherDirectory,
} from '../domain/ports/index.js';
import type { AssignCourseOfferingTeacherCommand } from './assign-course-offering-teacher.types.js';
import { buildCourseOfferingDto } from './course-offering-dto.js';

export interface AssignCourseOfferingTeacherDependencies {
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly teacherDirectory: TeacherDirectory;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Asigna o reasigna el docente de un curso del semestre bajo bloqueo de fila (`FOR UPDATE`),
 * auditando `before` y `after` en la misma transacción. Si el docente no cambia, es idempotente
 * y no escribe ni audita (HU-051, RF-051, RS-002, RS-020).
 */
export class AssignCourseOfferingTeacherUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: AssignCourseOfferingTeacherDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: AssignCourseOfferingTeacherCommand): Promise<CourseOfferingDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const current = await this.deps.courseOfferingRepository.findByIdForUpdate(
        command.courseOfferingId,
      );
      if (!current) {
        throw new CourseOfferingNotFoundError(command.courseOfferingId);
      }

      const previousTeacherId = current.teacher?.id ?? null;
      if (previousTeacherId === command.teacherId) {
        return buildCourseOfferingDto(current);
      }

      const assignable = await this.deps.teacherDirectory.isAssignable(command.teacherId);
      if (!assignable) {
        throw new TeacherNotAssignableError();
      }

      const now = this.clock();
      const updated = await this.deps.courseOfferingRepository.assignTeacher({
        id: current.id,
        teacherId: command.teacherId,
        actorId: command.actorId,
        now,
      });

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'CourseOffering',
        entityId: updated.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { teacherId: previousTeacherId },
        after: { teacherId: command.teacherId },
      });

      return buildCourseOfferingDto(updated);
    });
  }
}
