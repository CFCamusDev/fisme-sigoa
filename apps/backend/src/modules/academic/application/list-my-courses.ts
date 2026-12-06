import { myCoursesResponseSchema, type MyCoursesResponse } from '@sigoa/shared';
import type {
  CourseOfferingRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { buildCourseOfferingDto } from './course-offering-dto.js';
import type { ListMyCoursesCommand } from './list-my-courses.types.js';

export interface ListMyCoursesDependencies {
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

/**
 * Lista los cursos del semestre asignados al docente autenticado (alcance PROPIO),
 * sin parámetro de usuario en el comando para prevenir IDOR (HU-051, RF-051, RS-011).
 */
export class ListMyCoursesUseCase {
  constructor(private readonly deps: ListMyCoursesDependencies) {}

  async execute(command: ListMyCoursesCommand): Promise<MyCoursesResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.ver',
      scope: 'OWN',
    });

    const result = await this.deps.courseOfferingRepository.listMine({
      teacherId: command.actorId,
      semesterId: command.semesterId,
      page: command.page,
      pageSize: command.pageSize,
    });

    return myCoursesResponseSchema.parse({
      items: result.items.map(buildCourseOfferingDto),
      total: result.total,
      page: command.page,
      pageSize: command.pageSize,
    });
  }
}
