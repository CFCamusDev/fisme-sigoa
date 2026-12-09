import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { OpenPlanAssessmentRequest, OpenPlanAssessmentResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { openPlanAssessment } from '../api/open-plan-assessment';
import { planAssessmentKeys } from './plan-assessment-keys';

export function useOpenPlanAssessment(
  executionId: string,
): UseMutationResult<OpenPlanAssessmentResponse, ApiError, OpenPlanAssessmentRequest> {
  const queryClient = useQueryClient();

  return useMutation<OpenPlanAssessmentResponse, ApiError, OpenPlanAssessmentRequest>({
    mutationFn: (body) => openPlanAssessment(body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: planAssessmentKeys.byExecution(executionId),
      });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: planAssessmentKeys.byExecution(executionId),
        });
      }
    },
  });
}
