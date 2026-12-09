import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { UpdateAlignmentMarkScaleResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  updateAlignmentMarkScale,
  type UpdateAlignmentMarkScaleParams,
} from '../api/update-alignment-mark-scale';
import { alignmentMatrixKeys } from './alignment-matrix-keys';

export function useUpdateAlignmentMarkScale(
  studyPlanId: string,
): UseMutationResult<UpdateAlignmentMarkScaleResponse, ApiError, UpdateAlignmentMarkScaleParams> {
  const queryClient = useQueryClient();

  return useMutation<UpdateAlignmentMarkScaleResponse, ApiError, UpdateAlignmentMarkScaleParams>({
    mutationFn: (params) => updateAlignmentMarkScale(params),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: alignmentMatrixKeys.byStudyPlan(studyPlanId),
      });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: alignmentMatrixKeys.byStudyPlan(studyPlanId),
        });
      }
    },
  });
}
