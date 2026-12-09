import {
  instrumentTransitionResponseSchema,
  type InstrumentTransitionResponseDto,
  type ObserveInstrumentRequestDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ObserveInstrumentParams extends ObserveInstrumentRequestDto {
  readonly instrumentId: string;
}

export async function observeInstrument(
  params: ObserveInstrumentParams,
): Promise<InstrumentTransitionResponseDto> {
  const { instrumentId, ...body } = params;
  const response = await apiClient.post<unknown>(
    `/instruments/${encodeURIComponent(instrumentId)}/observe`,
    body,
  );
  return instrumentTransitionResponseSchema.parse(response.data);
}
