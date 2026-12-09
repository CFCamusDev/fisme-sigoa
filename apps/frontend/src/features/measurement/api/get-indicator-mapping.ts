import { indicatorMappingDtoSchema, type IndicatorMappingDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getIndicatorMapping(instrumentId: string): Promise<IndicatorMappingDto> {
  const response = await apiClient.get<unknown>(
    `/instruments/${encodeURIComponent(instrumentId)}/indicators`,
  );
  return indicatorMappingDtoSchema.parse(response.data);
}
