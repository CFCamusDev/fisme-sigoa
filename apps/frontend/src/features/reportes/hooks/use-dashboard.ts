import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DashboardResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getDashboard, type GetDashboardParams } from '../api/get-dashboard';
import { dashboardKeys } from './dashboard-keys';

const STALE_TIME_MS = 30_000;

/** Dashboard general (HU-069). Solo lectura: TanStack Query comparte la petición en vuelo por clave. */
export function useDashboard(
  params: GetDashboardParams = {},
): UseQueryResult<DashboardResponseDto, ApiError> {
  return useQuery<DashboardResponseDto, ApiError>({
    queryKey: dashboardKeys.detail(params.semester, params.upcomingDays),
    queryFn: () => getDashboard(params),
    staleTime: STALE_TIME_MS,
    refetchOnWindowFocus: false,
  });
}
