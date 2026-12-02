import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SessionConvocationDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { retryConvocation } from '../api/retry-convocation';
import { sessionKeys } from './session-keys';

/** Reintenta los envíos fallidos de la última convocatoria; una sola petición en vuelo por sesión. */
export function useRetryConvocation(): UseMutationResult<SessionConvocationDto, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<SessionConvocationDto, ApiError, string>({
    mutationFn: (sessionId) =>
      shareInFlight(`retry-convocation:${sessionId}`, () => retryConvocation(sessionId)),
    retry: false,
    onSuccess: (_data, sessionId) => {
      void queryClient.invalidateQueries({ queryKey: sessionKeys.convocations(sessionId) });
    },
    onError: (error, sessionId) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: sessionKeys.convocations(sessionId) });
      }
    },
  });
}
