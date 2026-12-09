import {
  instrumentDtoSchema,
  type CreateInstrumentRequestDto,
  type InstrumentDto,
} from '@sigoa/shared';
import { z } from 'zod';
import { apiClient } from '@/lib/axios';

const instrumentResponseSchema = z.object({ instrument: instrumentDtoSchema }).strict();

export async function createInstrument(body: CreateInstrumentRequestDto): Promise<InstrumentDto> {
  const response = await apiClient.post<unknown>('/instruments', body);
  return instrumentResponseSchema.parse(response.data).instrument;
}
