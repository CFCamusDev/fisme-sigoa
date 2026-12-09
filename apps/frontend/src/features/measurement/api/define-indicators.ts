import {
  defineIndicatorsResponseSchema,
  type DefineIndicatorsRequestDto,
  type DefineIndicatorsResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface DefineIndicatorsParams {
  readonly instrumentId: string;
  readonly payload: DefineIndicatorsRequestDto;
}

export async function defineIndicators(
  params: DefineIndicatorsParams,
): Promise<DefineIndicatorsResponseDto> {
  const response = await apiClient.put<unknown>(
    `/instruments/${encodeURIComponent(params.instrumentId)}/indicators`,
    params.payload,
  );
  return defineIndicatorsResponseSchema.parse(response.data);
}
