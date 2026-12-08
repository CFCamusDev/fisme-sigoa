import type { InstrumentTransitionResponseDto } from '@sigoa/shared';

export interface ObserveInstrumentCommand {
  readonly actorId: string;
  readonly instrumentId: string;
  readonly comment: string;
}

export type ObserveInstrumentResult = InstrumentTransitionResponseDto;
