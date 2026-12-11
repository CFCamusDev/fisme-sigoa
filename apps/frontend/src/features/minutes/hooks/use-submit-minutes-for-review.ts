import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { MinutesDto, SubmitMinutesForReviewBody } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { sessionKeys } from '@/features/sessions';
import { submitMinutesForReview } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export interface SubmitMinutesForReviewVariables {
  readonly minutesId: string;
  readonly body: SubmitMinutesForReviewBody;
}

/**
 * Envía el acta en Borrador a revisión (HU-044, CA1). Comparte una única petición en vuelo por acta
 * ante clics repetidos y vuelve a consultar tras 404/409.
 */
export function useSubmitMinutesForReview(
  sessionId: string,
): UseMutationResult<MinutesDto, ApiError, SubmitMinutesForReviewVariables> {
  const queryClient = useQueryClient();

  return useMutation<MinutesDto, ApiError, SubmitMinutesForReviewVariables>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: ({ minutesId, body }) =>
      shareInFlight(`submit-minutes:${minutesId}`, () => submitMinutesForReview(minutesId, body)),
    retry: false,
    onSuccess: (minutes) => {
      queryClient.setQueryData(minutesKeys.bySession(sessionId), minutes);
      void queryClient.invalidateQueries({ queryKey: sessionKeys.evidences(sessionId) });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
      }
    },
  });
}
