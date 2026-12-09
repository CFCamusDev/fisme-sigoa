import {
  instrumentTransitionResponseSchema,
  type InstrumentTransitionResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface SubmitInstrumentParams {
  readonly instrumentId: string;
}

export async function submitInstrument(
  params: SubmitInstrumentParams,
): Promise<InstrumentTransitionResponseDto> {
  const response = await apiClient.post<unknown>(
    `/instruments/${encodeURIComponent(params.instrumentId)}/submit`,
    {},
  );
  return instrumentTransitionResponseSchema.parse(response.data);
}
