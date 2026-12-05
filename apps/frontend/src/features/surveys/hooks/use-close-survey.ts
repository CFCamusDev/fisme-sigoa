import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CloseSurveyRequest, SurveyDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { closeSurvey } from '../api/close-survey';
import { surveyKeys, surveyResultsKeys } from './survey-keys';

export interface CloseSurveyVariables {
  readonly surveyId: string;
  readonly data?: CloseSurveyRequest;
}

export function useCloseSurvey(
  sessionId: string,
): UseMutationResult<SurveyDto, ApiError, CloseSurveyVariables> {
  const queryClient = useQueryClient();

  return useMutation<SurveyDto, ApiError, CloseSurveyVariables>({
    mutationFn: ({ surveyId, data }) =>
      shareInFlight(`close-survey:${surveyId}`, () => closeSurvey({ surveyId, data })),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: surveyKeys.bySession(sessionId) });
      void queryClient.invalidateQueries({
        queryKey: surveyResultsKeys.bySurvey(variables.surveyId),
      });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: surveyKeys.bySession(sessionId) });
      }
    },
  });
}
