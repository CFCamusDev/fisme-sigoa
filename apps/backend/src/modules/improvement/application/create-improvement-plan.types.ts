import type { ImprovementPlanDto } from '@sigoa/shared';

export interface CreateImprovementPlanCommand {
  readonly year: number;
  readonly actionIds: readonly string[];
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type CreateImprovementPlanResult = ImprovementPlanDto;
