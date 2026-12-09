import {
  saveInstrumentCriteriaResponseSchema,
  type SaveInstrumentCriteriaRequestDto,
  type SaveInstrumentCriteriaResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface SaveInstrumentCriteriaParams {
  readonly instrumentId: string;
  readonly criteria: SaveInstrumentCriteriaRequestDto['criteria'];
}

export async function saveInstrumentCriteria(
  params: SaveInstrumentCriteriaParams,
): Promise<SaveInstrumentCriteriaResponseDto> {
  const response = await apiClient.put<unknown>(
    `/instruments/${encodeURIComponent(params.instrumentId)}/criteria`,
    { criteria: params.criteria },
  );
  return saveInstrumentCriteriaResponseSchema.parse(response.data);
}
