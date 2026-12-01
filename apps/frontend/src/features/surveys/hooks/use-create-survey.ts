import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CreateSurveyRequest, SurveyDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { createSurvey } from '../api/create-survey';
import { surveyKeys } from './survey-keys';

export function useCreateSurvey(
  sessionId: string,
): UseMutationResult<SurveyDto, ApiError, CreateSurveyRequest> {
  const queryClient = useQueryClient();

  return useMutation<SurveyDto, ApiError, CreateSurveyRequest>({
    mutationFn: (data) =>
      shareInFlight(`create-survey:${sessionId}:${data.title.trim()}`, () =>
        createSurvey({ sessionId, data }),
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
