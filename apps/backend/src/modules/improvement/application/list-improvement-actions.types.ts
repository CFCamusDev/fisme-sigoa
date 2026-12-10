import type { ImprovementActionStatusDto, ListImprovementActionsResponseDto } from '@sigoa/shared';

export interface ListImprovementActionsCommand {
  readonly page: number;
  readonly pageSize: number;
  readonly status?: ImprovementActionStatusDto | undefined;
  readonly attributeResultId?: string | undefined;
  readonly withoutPlan?: boolean | undefined;
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type ListImprovementActionsResult = ListImprovementActionsResponseDto;
