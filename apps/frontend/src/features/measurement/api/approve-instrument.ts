import {
  instrumentTransitionResponseSchema,
  type InstrumentTransitionResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ApproveInstrumentParams {
  readonly instrumentId: string;
}

export async function approveInstrument(
  params: ApproveInstrumentParams,
): Promise<InstrumentTransitionResponseDto> {
  const response = await apiClient.post<unknown>(
    `/instruments/${encodeURIComponent(params.instrumentId)}/approve`,
    {},
  );
  return instrumentTransitionResponseSchema.parse(response.data);
}
