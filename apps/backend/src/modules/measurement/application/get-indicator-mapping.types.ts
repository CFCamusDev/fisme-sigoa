import type { IndicatorMappingDto } from '@sigoa/shared';

export interface GetIndicatorMappingQuery {
  readonly actorId: string;
  readonly instrumentId: string;
}

export type GetIndicatorMappingResult = IndicatorMappingDto;
