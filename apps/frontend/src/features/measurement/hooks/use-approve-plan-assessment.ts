import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { ApprovePlanAssessmentResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { approvePlanAssessment } from '../api/approve-plan-assessment';
import { planAssessmentKeys } from './plan-assessment-keys';

export function useApprovePlanAssessment(
  executionId: string,
): UseMutationResult<ApprovePlanAssessmentResponse, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<ApprovePlanAssessmentResponse, ApiError, string>({
    mutationFn: (planId) => approvePlanAssessment(planId),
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
