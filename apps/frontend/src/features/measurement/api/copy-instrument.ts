import {
  instrumentDtoSchema,
  type CopyInstrumentRequestDto,
  type InstrumentDto,
} from '@sigoa/shared';
import { z } from 'zod';
import { apiClient } from '@/lib/axios';

const instrumentResponseSchema = z.object({ instrument: instrumentDtoSchema }).strict();

export interface CopyInstrumentParams extends CopyInstrumentRequestDto {
  readonly sourceInstrumentId: string;
}

export async function copyInstrument(params: CopyInstrumentParams): Promise<InstrumentDto> {
  const { sourceInstrumentId, ...body } = params;
  const response = await apiClient.post<unknown>(
    `/instruments/${encodeURIComponent(sourceInstrumentId)}/copy`,
    body,
  );
  return instrumentResponseSchema.parse(response.data).instrument;
}
