import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { MinutesDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { generateMinutes } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

/** Genera el acta; un doble clic o un efecto repetido comparten una sola petición (AGENTS §5). */
export function useGenerateMinutes(): UseMutationResult<MinutesDto, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<MinutesDto, ApiError, string>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (sessionId) =>
      shareInFlight(`generate-minutes:${sessionId}`, () => generateMinutes(sessionId)),
    retry: false,
    onSuccess: (minutes, sessionId) => {
      queryClient.setQueryData(minutesKeys.bySession(sessionId), minutes);
    },
    onError: (error, sessionId) => {
      // 409: otra persona ya la generó o la sesión cambió; se vuelve a leer el estado real.
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
      }
    },
  });
}
