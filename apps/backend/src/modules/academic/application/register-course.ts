import type { CourseDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { StudyPlanNotFoundError } from '../domain/errors/study-plan-not-found-error.js';
import { assertUniqueCourseCode, normalizeCourseCode } from '../domain/policies/course-code.js';
import type {
  CourseRepository,
  StudyPlanPermissionChecker,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { buildCourseDto, snapshotCourse } from './course-dto.js';
import type { RegisterCourseCommand } from './register-course.types.js';

export interface RegisterCourseDependencies {
  readonly studyPlanRepository: StudyPlanRepository;
  readonly courseRepository: CourseRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Registra un curso dentro de un plan de estudios verificando unicidad del código
 * bajo bloqueo del plan y auditando en la misma transacción (HU-050, RF-050, RS-002, RS-020).
 */
export class RegisterCourseUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: RegisterCourseDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: RegisterCourseCommand): Promise<CourseDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const studyPlan = await this.deps.studyPlanRepository.findByIdForUpdate(command.studyPlanId);
      if (!studyPlan) {
        throw new StudyPlanNotFoundError(command.studyPlanId);
      }

      const normalizedCode = normalizeCourseCode(command.code);
      const existingCourses = await this.deps.courseRepository.listByPlan(studyPlan.id);

      assertUniqueCourseCode({
        code: normalizedCode,
        existingCodes: existingCourses.map((course) => course.code),
      });

      const now = this.clock();
      const created = await this.deps.courseRepository.create({
        studyPlanId: studyPlan.id,
        cycle: command.cycle,
        code: normalizedCode,
        name: command.name.trim(),
        credits: command.credits,
        actorId: command.actorId,
        now,
      });

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'Course',
        entityId: created.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: snapshotCourse(created),
      });

      return buildCourseDto(created);
    });
  }
}
