import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { MinutesDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { signMinutes } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export interface SignMinutesVariables {
  readonly minutesId: string;
  readonly file: File;
  readonly expectedUpdatedAt: string;
}

/**
 * Firma el acta En revisión con el PDF firmado (HU-045, CA1). Un acta se firma una sola vez: comparte una
 * única petición en vuelo por acta ante clics repetidos y vuelve a consultar tras 400/404/409.
 */
export function useSignMinutes(
  sessionId: string,
): UseMutationResult<MinutesDto, ApiError, SignMinutesVariables> {
  const queryClient = useQueryClient();

  return useMutation<MinutesDto, ApiError, SignMinutesVariables>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: ({ minutesId, file, expectedUpdatedAt }) =>
      shareInFlight(`sign-minutes:${minutesId}`, () =>
        signMinutes(minutesId, file, { expectedUpdatedAt }),
      ),
    retry: false,
    onSuccess: (minutes) => {
      queryClient.setQueryData(minutesKeys.bySession(sessionId), minutes);
      // Firmar una corrección anula a la original (HU-046): sus consultas por id quedan obsoletas.
      void queryClient.invalidateQueries({ queryKey: minutesKeys.byIdAll() });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
      }
    },
  });
}
