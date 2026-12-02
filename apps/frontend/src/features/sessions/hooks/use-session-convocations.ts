import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { SessionConvocationOverview } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getSessionConvocations } from '../api/get-session-convocations';
import { sessionKeys } from './session-keys';

export function useSessionConvocations(
  sessionId: string | undefined,
): UseQueryResult<SessionConvocationOverview, ApiError> {
  return useQuery<SessionConvocationOverview, ApiError>({
    queryKey: sessionKeys.convocations(sessionId ?? ''),
    queryFn: () => getSessionConvocations(sessionId!),
    enabled: Boolean(sessionId),
    staleTime: 0,
    retry: false,
  });
}
