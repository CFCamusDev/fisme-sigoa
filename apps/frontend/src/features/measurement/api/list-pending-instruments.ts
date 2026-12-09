import {
  INSTRUMENT_LIST_DEFAULT_PAGE,
  INSTRUMENT_LIST_DEFAULT_PAGE_SIZE,
  pendingInstrumentsResponseSchema,
  type PendingInstrumentsResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListPendingInstrumentsParams {
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listPendingInstruments(
  params: ListPendingInstrumentsParams = {},
): Promise<PendingInstrumentsResponseDto> {
  const response = await apiClient.get<unknown>('/instruments/pending-approval', {
    params: {
      page: params.page ?? INSTRUMENT_LIST_DEFAULT_PAGE,
      pageSize: params.pageSize ?? INSTRUMENT_LIST_DEFAULT_PAGE_SIZE,
    },
  });
  return pendingInstrumentsResponseSchema.parse(response.data);
}
