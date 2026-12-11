import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { MinutesDto, ReturnMinutesToDraftBody } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { sessionKeys } from '@/features/sessions';
import { returnMinutesToDraft } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export interface ReturnMinutesToDraftVariables {
  readonly minutesId: string;
  readonly body: ReturnMinutesToDraftBody;
}

/**
 * Devuelve el acta En revisión a Borrador con comentario (HU-044, CA2). Comparte una única petición
 * en vuelo por acta ante clics repetidos y vuelve a consultar tras éxito o 404/409.
 */
export function useReturnMinutesToDraft(
  sessionId: string,
): UseMutationResult<MinutesDto, ApiError, ReturnMinutesToDraftVariables> {
  const queryClient = useQueryClient();

  return useMutation<MinutesDto, ApiError, ReturnMinutesToDraftVariables>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: ({ minutesId, body }) =>
      shareInFlight(`return-minutes:${minutesId}`, () => returnMinutesToDraft(minutesId, body)),
    retry: false,
    onSuccess: (minutes) => {
      queryClient.setQueryData(minutesKeys.bySession(sessionId), minutes);
      void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
      void queryClient.invalidateQueries({ queryKey: sessionKeys.evidences(sessionId) });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
      }
    },
  });
}
