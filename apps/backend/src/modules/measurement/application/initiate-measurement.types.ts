import type { InitiateMeasurementResponseDto } from '@sigoa/shared';

export interface InitiateMeasurementCommand {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly actorId: string;
  readonly ip?: string | null;
}

export type InitiateMeasurementResult = InitiateMeasurementResponseDto;
