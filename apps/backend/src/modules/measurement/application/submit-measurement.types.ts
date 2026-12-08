import type { MeasurementTransitionResponseDto } from '@sigoa/shared';

export interface SubmitMeasurementCommand {
  readonly measurementId: string;
  readonly actorId: string;
  readonly ip?: string | null;
}

export type SubmitMeasurementResult = MeasurementTransitionResponseDto;
