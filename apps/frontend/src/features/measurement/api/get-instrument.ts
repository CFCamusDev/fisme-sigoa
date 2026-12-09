import { instrumentDtoSchema, type InstrumentDto } from '@sigoa/shared';
import { z } from 'zod';
import { apiClient } from '@/lib/axios';

const instrumentResponseSchema = z.object({ instrument: instrumentDtoSchema }).strict();

export async function getInstrument(instrumentId: string): Promise<InstrumentDto> {
  const response = await apiClient.get<unknown>(`/instruments/${encodeURIComponent(instrumentId)}`);
  return instrumentResponseSchema.parse(response.data).instrument;
}
