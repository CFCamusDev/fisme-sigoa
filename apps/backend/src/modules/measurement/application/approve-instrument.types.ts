import type { InstrumentTransitionResponseDto } from '@sigoa/shared';

export interface ApproveInstrumentCommand {
  readonly actorId: string;
  readonly instrumentId: string;
}

export type ApproveInstrumentResult = InstrumentTransitionResponseDto;
