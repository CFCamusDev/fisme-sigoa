import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SessionLinkResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { setSessionLink, type SetSessionLinkParams } from '../api/set-session-link';
import { surveyKeys } from './survey-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

/**
 * Activates, regenerates or deactivates the session link of a survey (HU-037).
 * The returned URL only lives in the mutation result: it is never put in the query cache.
 */
export function useSetSessionLink(
  sessionId: string,
): UseMutationResult<SessionLinkResponse, ApiError, SetSessionLinkParams> {
  const queryClient = useQueryClient();

  return useMutation<SessionLinkResponse, ApiError, SetSessionLinkParams>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (params) =>
      shareInFlight(`session-link:${params.surveyId}:${String(params.enabled)}`, () =>
        setSessionLink(params),
      ),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: surveyKeys.bySession(sessionId) });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: surveyKeys.bySession(sessionId) });
      }
    },
  });
}
