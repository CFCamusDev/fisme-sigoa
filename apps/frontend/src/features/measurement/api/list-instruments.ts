import { listInstrumentsResponseSchema, type ListInstrumentsResponseDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListInstrumentsParams {
  readonly courseOfferingId?: string;
  readonly examples?: boolean;
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listInstruments(
  params: ListInstrumentsParams,
): Promise<ListInstrumentsResponseDto> {
  const response = await apiClient.get<unknown>('/instruments', {
    params: {
      ...(params.courseOfferingId ? { courseOfferingId: params.courseOfferingId } : {}),
      ...(params.examples !== undefined ? { examples: String(params.examples) } : {}),
      ...(params.page !== undefined ? { page: params.page } : {}),
      ...(params.pageSize !== undefined ? { pageSize: params.pageSize } : {}),
    },
  });
  return listInstrumentsResponseSchema.parse(response.data);
}
