import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SurveyQuestionDto, UpdateSurveyQuestionRequest } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { updateSurveyQuestion } from '../api/update-survey-question';
import { surveyKeys } from './survey-keys';

export interface UpdateSurveyQuestionVariables {
  readonly questionId: string;
  readonly data: UpdateSurveyQuestionRequest;
}

export function useUpdateSurveyQuestion(
  sessionId: string,
): UseMutationResult<SurveyQuestionDto, ApiError, UpdateSurveyQuestionVariables> {
  const queryClient = useQueryClient();

  return useMutation<SurveyQuestionDto, ApiError, UpdateSurveyQuestionVariables>({
    mutationFn: ({ questionId, data }) =>
      shareInFlight(`update-survey-question:${questionId}:${JSON.stringify(data)}`, () =>
        updateSurveyQuestion({ questionId, data }),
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
