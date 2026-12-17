import type { ImprovementPlanDto } from '@sigoa/shared';

export interface SubmitImprovementPlanCommand {
  readonly planId: string;
  readonly resolutionId: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type SubmitImprovementPlanResult = ImprovementPlanDto;
