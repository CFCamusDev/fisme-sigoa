import { enrollmentListResponseSchema, type EnrollmentListResponseDto } from '@sigoa/shared';
import { CourseOfferingNotFoundError } from '../domain/errors/course-offering-not-found-error.js';
import type {
  CourseOfferingRepository,
  EnrollmentRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { buildCourseOfferingDto } from './course-offering-dto.js';
import { buildEnrollmentDto } from './enrollment-dto.js';
import type { ListEnrollmentsCommand } from './list-enrollments.types.js';

export interface ListEnrollmentsDependencies {
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly enrollmentRepository: EnrollmentRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

/**
 * Lists paginated enrollments of a course offering along with its offering header (HU-052, INC-1, RF-052).
 */
export class ListEnrollmentsUseCase {
  constructor(private readonly deps: ListEnrollmentsDependencies) {}

  async execute(command: ListEnrollmentsCommand): Promise<EnrollmentListResponseDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });

    const offering = await this.deps.courseOfferingRepository.findById(command.courseOfferingId);
    if (!offering) {
      throw new CourseOfferingNotFoundError(command.courseOfferingId);
    }

    const result = await this.deps.enrollmentRepository.listByOffering({
      courseOfferingId: offering.id,
      page: command.page,
      pageSize: command.pageSize,
    });

    return enrollmentListResponseSchema.parse({
      offering: buildCourseOfferingDto(offering),
      items: result.items.map(buildEnrollmentDto),
      total: result.total,
      page: command.page,
      pageSize: command.pageSize,
    });
  }
}
