import type { MeasurementTransitionResponseDto } from '@sigoa/shared';

export interface ReviewMeasurementCommand {
  readonly measurementId: string;
  readonly actorId: string;
  readonly ip?: string | null;
}

export type ReviewMeasurementResult = MeasurementTransitionResponseDto;
