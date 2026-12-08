import type { CourseMeasurementDetailResponseDto } from '@sigoa/shared';

export interface GetCourseMeasurementQuery {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly actorId: string;
}

export type GetCourseMeasurementResult = CourseMeasurementDetailResponseDto;
