import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { ReorderSurveyRequest, SurveyDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { reorderSurvey } from '../api/reorder-survey';
import { surveyKeys } from './survey-keys';

export interface ReorderSurveyVariables {
  readonly surveyId: string;
  readonly data: ReorderSurveyRequest;
}

export function useReorderSurvey(
  sessionId: string,
): UseMutationResult<SurveyDto, ApiError, ReorderSurveyVariables> {
  const queryClient = useQueryClient();

  return useMutation<SurveyDto, ApiError, ReorderSurveyVariables>({
    mutationFn: ({ surveyId, data }) =>
      shareInFlight(`reorder-survey:${surveyId}:${JSON.stringify(data)}`, () =>
        reorderSurvey({ surveyId, data }),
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
