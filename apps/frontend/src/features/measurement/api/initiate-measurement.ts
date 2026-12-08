import {
  initiateMeasurementResponseSchema,
  type InitiateMeasurementRequestDto,
  type InitiateMeasurementResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface InitiateMeasurementParams extends InitiateMeasurementRequestDto {
  readonly courseOfferingId: string;
}

export async function initiateMeasurement({
  courseOfferingId,
  instrumentId,
}: InitiateMeasurementParams): Promise<InitiateMeasurementResponseDto> {
  const response = await apiClient.post<unknown>(
    `/course-offerings/${encodeURIComponent(courseOfferingId)}/measurements`,
    { instrumentId },
  );
  return initiateMeasurementResponseSchema.parse(response.data);
}
