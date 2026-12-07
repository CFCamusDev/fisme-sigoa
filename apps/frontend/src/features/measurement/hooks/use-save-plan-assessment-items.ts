import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SavePlanAssessmentItemsResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  savePlanAssessmentItems,
  type SavePlanAssessmentItemsParams,
} from '../api/save-plan-assessment-items';
import { planAssessmentKeys } from './plan-assessment-keys';

export function useSavePlanAssessmentItems(
  executionId: string,
): UseMutationResult<SavePlanAssessmentItemsResponse, ApiError, SavePlanAssessmentItemsParams> {
  const queryClient = useQueryClient();

  return useMutation<SavePlanAssessmentItemsResponse, ApiError, SavePlanAssessmentItemsParams>({
    mutationFn: (params) => savePlanAssessmentItems(params),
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
