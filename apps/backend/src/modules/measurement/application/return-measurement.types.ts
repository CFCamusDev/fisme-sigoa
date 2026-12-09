import type { MeasurementTransitionResponseDto } from '@sigoa/shared';

export interface ReturnMeasurementCommand {
  readonly measurementId: string;
  readonly observations: string;
  readonly actorId: string;
  readonly ip?: string | null;
}

export type ReturnMeasurementResult = MeasurementTransitionResponseDto;
