import { pendingReviewMeasurementsResponseSchema } from '@sigoa/shared';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type {
  ListMeasurementsPendingReviewQuery,
  ListMeasurementsPendingReviewResult,
} from './list-measurements-pending-review.types.js';

export interface ListMeasurementsPendingReviewDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
}

/**
 * Lista las mediciones enviadas, de la más antigua a la más reciente, para la bandeja de
 * revisión del Presidente del Comité (RF-059, HU-059, INC-2).
 */
export class ListMeasurementsPendingReviewUseCase {
  constructor(private readonly deps: ListMeasurementsPendingReviewDependencies) {}

  async execute(
    query: ListMeasurementsPendingReviewQuery,
  ): Promise<ListMeasurementsPendingReviewResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'medicion.revisar',
      scope: 'GLOBAL',
    });

    const page = await this.deps.courseMeasurementRepository.listPendingReview({
      page: query.page,
      pageSize: query.pageSize,
    });

    return pendingReviewMeasurementsResponseSchema.parse({
      items: page.items.map((item) => ({
        id: item.id,
        courseOfferingId: item.courseOfferingId,
        instrumentId: item.instrumentId,
        courseName: item.courseName,
        semesterCode: item.semesterCode,
        instrumentTitle: item.instrumentTitle,
        instrumentVersion: item.instrumentVersion,
        status: 'SENT',
        submittedAt: item.submittedAt.toISOString(),
      })),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }
}
