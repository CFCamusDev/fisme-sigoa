import type { ListInstrumentsResponseDto } from '@sigoa/shared';

export interface ListInstrumentsQuery {
  readonly actorId: string;
  readonly courseOfferingId?: string;
  readonly examples?: boolean;
  readonly page: number;
  readonly pageSize: number;
}

export type ListInstrumentsResult = ListInstrumentsResponseDto;
