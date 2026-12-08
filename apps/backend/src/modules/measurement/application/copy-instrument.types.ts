import type { InstrumentDto } from '@sigoa/shared';

export interface CopyInstrumentCommand {
  readonly actorId: string;
  readonly sourceInstrumentId: string;
  readonly courseOfferingId: string;
  readonly title?: string;
  readonly ip?: string | null;
}

export interface CopyInstrumentResult {
  readonly instrument: InstrumentDto;
}
