import type { ImprovementActionDetailDto } from '@sigoa/shared';

export interface GetImprovementActionQuery {
  readonly actionId: string;
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type GetImprovementActionResult = ImprovementActionDetailDto;
