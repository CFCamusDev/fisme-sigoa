import type { ImprovementActionDto } from '@sigoa/shared';

export interface AdvanceImprovementActionCommand {
  readonly actionId: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type AdvanceImprovementActionResult = ImprovementActionDto;
