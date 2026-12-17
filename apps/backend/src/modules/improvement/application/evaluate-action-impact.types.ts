import type { EvaluateActionImpactResponseDto } from '@sigoa/shared';

export interface EvaluateActionImpactCommand {
  readonly actionId: string;
  readonly assessment: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type EvaluateActionImpactResult = EvaluateActionImpactResponseDto;
