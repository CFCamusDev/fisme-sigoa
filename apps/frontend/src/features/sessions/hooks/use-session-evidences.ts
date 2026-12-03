import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ListSessionEvidencesResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listSessionEvidences } from '../api/session-evidences';
import { sessionKeys } from './session-keys';

export function useSessionEvidences(
  sessionId: string | undefined,
): UseQueryResult<ListSessionEvidencesResponse, ApiError> {
  return useQuery<ListSessionEvidencesResponse, ApiError>({
    queryKey: sessionKeys.evidences(sessionId ?? ''),
    queryFn: () => listSessionEvidences(sessionId!),
    enabled: Boolean(sessionId),
    staleTime: 0,
    retry: false,
  });
}
