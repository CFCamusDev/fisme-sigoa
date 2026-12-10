import type { DashboardResponseDto } from '@sigoa/shared';

export interface GetDashboardCommand {
  readonly actorId: string;
  readonly semester?: string | undefined;
  readonly upcomingDays: number;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type GetDashboardResult = DashboardResponseDto;
