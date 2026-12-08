import type { DefineIndicatorsRequestDto, DefineIndicatorsResponseDto } from '@sigoa/shared';

export interface DefineIndicatorsCommand {
  readonly actorId: string;
  readonly instrumentId: string;
  readonly input: DefineIndicatorsRequestDto;
  readonly ip?: string | null;
}

export type DefineIndicatorsResult = DefineIndicatorsResponseDto;
