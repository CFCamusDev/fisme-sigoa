import type { InstrumentDto } from '@sigoa/shared';

export interface GetInstrumentQuery {
  readonly actorId: string;
  readonly instrumentId: string;
}

export interface GetInstrumentResult {
  readonly instrument: InstrumentDto;
}
