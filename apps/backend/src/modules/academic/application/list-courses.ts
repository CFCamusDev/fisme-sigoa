import { courseListResponseSchema, type CourseListResponse } from '@sigoa/shared';
import { StudyPlanNotFoundError } from '../domain/errors/study-plan-not-found-error.js';
import type {
  CourseRepository,
  StudyPlanPermissionChecker,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { buildCourseDto } from './course-dto.js';
import type { ListCoursesQueryInput } from './list-courses.types.js';

export interface ListCoursesDependencies {
  readonly studyPlanRepository: StudyPlanRepository;
  readonly courseRepository: CourseRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

/**
 * Lista de forma paginada los cursos de un plan de estudios ordenados por ciclo y código
 * (HU-050, INC-1, RF-050, RS-002).
 */
export class ListCoursesUseCase {
  constructor(private readonly deps: ListCoursesDependencies) {}

  async execute(input: ListCoursesQueryInput): Promise<CourseListResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });

    const studyPlan = await this.deps.studyPlanRepository.findById(input.studyPlanId);
    if (!studyPlan) {
      throw new StudyPlanNotFoundError(input.studyPlanId);
    }

    const page = await this.deps.courseRepository.listPage({
      studyPlanId: studyPlan.id,
      page: input.page,
      pageSize: input.pageSize,
    });

    return courseListResponseSchema.parse({
      items: page.items.map(buildCourseDto),
      page: input.page,
      pageSize: input.pageSize,
      total: page.total,
    });
  }
}
