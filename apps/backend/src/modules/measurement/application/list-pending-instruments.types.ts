import type { PendingInstrumentsResponseDto } from '@sigoa/shared';

export interface ListPendingInstrumentsQuery {
  readonly actorId: string;
  readonly page: number;
  readonly pageSize: number;
}

export type ListPendingInstrumentsResult = PendingInstrumentsResponseDto;
