import type { PendingReviewMeasurementsResponseDto } from '@sigoa/shared';

export interface ListMeasurementsPendingReviewQuery {
  readonly actorId: string;
  readonly page: number;
  readonly pageSize: number;
}

export type ListMeasurementsPendingReviewResult = PendingReviewMeasurementsResponseDto;
