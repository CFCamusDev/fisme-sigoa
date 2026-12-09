import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ListImprovementActionsResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  listImprovementActions,
  type ListImprovementActionsParams,
} from '../api/list-improvement-actions';
import { improvementKeys } from './improvement-keys';

export function useImprovementActions(
  params: ListImprovementActionsParams = {},
): UseQueryResult<ListImprovementActionsResponseDto, ApiError> {
  return useQuery<ListImprovementActionsResponseDto, ApiError>({
    queryKey: improvementKeys.list(params),
    queryFn: () => listImprovementActions(params),
    staleTime: 30_000,
    retry: false,
  });
}
