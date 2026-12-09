import type { CourseOfferingDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { CourseNotFoundError } from '../domain/errors/course-not-found-error.js';
import { SemesterNotFoundError } from '../domain/errors/semester-not-found-error.js';
import { TeacherNotAssignableError } from '../domain/errors/teacher-not-assignable-error.js';
import { normalizeOfferingGroup } from '../domain/policies/offering-group.js';
import type {
  CourseOfferingRepository,
  CourseRepository,
  SemesterReader,
  StudyPlanPermissionChecker,
  TeacherDirectory,
} from '../domain/ports/index.js';
import { buildCourseOfferingDto, snapshotCourseOffering } from './course-offering-dto.js';
import type { OpenCourseOfferingCommand } from './open-course-offering.types.js';

export interface OpenCourseOfferingDependencies {
  readonly courseRepository: CourseRepository;
  readonly semesterReader: SemesterReader;
  readonly teacherDirectory: TeacherDirectory;
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Abre un curso en un semestre con grupo normalizado y docente opcional,
 * garantizando unicidad y auditoría en la misma transacción (HU-051, RF-051, RS-002, RS-020).
 */
export class OpenCourseOfferingUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: OpenCourseOfferingDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: OpenCourseOfferingCommand): Promise<CourseOfferingDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const course = await this.deps.courseRepository.findById(command.courseId);
      if (!course) {
        throw new CourseNotFoundError(command.courseId);
      }

      const semester = await this.deps.semesterReader.findById(command.semesterId);
      if (!semester) {
        throw new SemesterNotFoundError(command.semesterId);
      }

      const teacherId = command.teacherId ?? null;
      if (teacherId !== null) {
        const assignable = await this.deps.teacherDirectory.isAssignable(teacherId);
        if (!assignable) {
          throw new TeacherNotAssignableError();
        }
      }

      const group = normalizeOfferingGroup(command.group);
      const now = this.clock();

      const created = await this.deps.courseOfferingRepository.create({
        courseId: course.id,
        semesterId: semester.id,
        semesterCode: semester.code,
        group,
        teacherId,
        actorId: command.actorId,
        now,
      });

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'CourseOffering',
        entityId: created.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: snapshotCourseOffering(created),
      });

      return buildCourseOfferingDto(created);
    });
  }
}
