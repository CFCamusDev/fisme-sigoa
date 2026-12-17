import {
  dashboardResponseSchema,
  type DashboardQueryDto,
  type DashboardResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface GetDashboardParams {
  readonly semester?: DashboardQueryDto['semester'];
  readonly upcomingDays?: number;
}

export async function getDashboard(params: GetDashboardParams = {}): Promise<DashboardResponseDto> {
  const response = await apiClient.get<unknown>('/dashboard', {
    params: {
      ...(params.semester ? { semester: params.semester } : {}),
      ...(params.upcomingDays !== undefined ? { upcomingDays: params.upcomingDays } : {}),
    },
  });
  return dashboardResponseSchema.parse(response.data);
}
