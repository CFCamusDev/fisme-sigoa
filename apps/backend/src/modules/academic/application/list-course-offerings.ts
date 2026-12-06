import { courseOfferingListResponseSchema, type CourseOfferingListResponse } from '@sigoa/shared';
import { SemesterNotFoundError } from '../domain/errors/semester-not-found-error.js';
import type {
  CourseOfferingRepository,
  SemesterReader,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { buildCourseOfferingDto } from './course-offering-dto.js';
import type { ListCourseOfferingsCommand } from './list-course-offerings.types.js';

export interface ListCourseOfferingsDependencies {
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly semesterReader: SemesterReader;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

/**
 * Lista los cursos abiertos de un semestre (alcance GLOBAL) verificando que el semestre exista
 * (HU-051, INC-1, RF-051, RS-002).
 */
export class ListCourseOfferingsUseCase {
  constructor(private readonly deps: ListCourseOfferingsDependencies) {}

  async execute(command: ListCourseOfferingsCommand): Promise<CourseOfferingListResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });

    const semester = await this.deps.semesterReader.findById(command.semesterId);
    if (!semester) {
      throw new SemesterNotFoundError(command.semesterId);
    }

    const result = await this.deps.courseOfferingRepository.listBySemester({
      semesterId: semester.id,
      page: command.page,
      pageSize: command.pageSize,
    });

    return courseOfferingListResponseSchema.parse({
      items: result.items.map(buildCourseOfferingDto),
      total: result.total,
      page: command.page,
      pageSize: command.pageSize,
    });
  }
}
