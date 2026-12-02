import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { StakeholderHistoryResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getStakeholderHistory } from '../api/get-stakeholder-history';
import { stakeholderKeys } from './stakeholder-keys';

/** Ficha e historial del constituyente; se refresca sola cuando se edita o anula (`stakeholderKeys.all`). */
export function useStakeholderHistory(
  stakeholderId: string,
): UseQueryResult<StakeholderHistoryResponse, ApiError> {
  return useQuery<StakeholderHistoryResponse, ApiError>({
    queryKey: stakeholderKeys.history(stakeholderId),
    queryFn: () => getStakeholderHistory(stakeholderId),
    staleTime: 30_000,
    retry: false,
  });
}
