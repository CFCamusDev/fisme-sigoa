import type { ImprovementPlanDto } from '@sigoa/shared';

export interface CloseImprovementPlanCommand {
  readonly planId: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type CloseImprovementPlanResult = ImprovementPlanDto;
