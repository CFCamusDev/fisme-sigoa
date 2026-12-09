import {
  courseMeasurementDetailResponseSchema,
  type CourseMeasurementDetailResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface GetCourseMeasurementParams {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
}

export async function getCourseMeasurement({
  courseOfferingId,
  instrumentId,
}: GetCourseMeasurementParams): Promise<CourseMeasurementDetailResponseDto> {
  const response = await apiClient.get<unknown>(
    `/course-offerings/${encodeURIComponent(courseOfferingId)}/instruments/${encodeURIComponent(instrumentId)}/measurement`,
  );
  return courseMeasurementDetailResponseSchema.parse(response.data);
}
