import type { InstrumentTransitionResponseDto } from '@sigoa/shared';

export interface SubmitInstrumentCommand {
  readonly actorId: string;
  readonly instrumentId: string;
}

export type SubmitInstrumentResult = InstrumentTransitionResponseDto;
