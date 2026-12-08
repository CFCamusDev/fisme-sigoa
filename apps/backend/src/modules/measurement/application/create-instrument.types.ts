import type { InstrumentDto } from '@sigoa/shared';
import type { InstrumentType } from '../domain/entities/instrument.js';

export interface CreateInstrumentCommand {
  readonly actorId: string;
  readonly courseOfferingId: string;
  readonly type: InstrumentType;
  readonly title: string;
  readonly ip?: string | null;
}

export interface CreateInstrumentResult {
  readonly instrument: InstrumentDto;
}
