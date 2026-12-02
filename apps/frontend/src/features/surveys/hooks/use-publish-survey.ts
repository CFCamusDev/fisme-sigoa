import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SurveyDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { publishSurvey } from '../api/publish-survey';
import { surveyKeys } from './survey-keys';

export function usePublishSurvey(
  sessionId: string,
): UseMutationResult<SurveyDto, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<SurveyDto, ApiError, string>({
    mutationFn: (surveyId) =>
      shareInFlight(`publish-survey:${surveyId}`, () => publishSurvey(surveyId)),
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
