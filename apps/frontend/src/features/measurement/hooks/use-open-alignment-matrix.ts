import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { OpenAlignmentMatrixInput, OpenAlignmentMatrixResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { openAlignmentMatrix } from '../api/open-alignment-matrix';
import { alignmentMatrixKeys } from './alignment-matrix-keys';

export function useOpenAlignmentMatrix(
  studyPlanId: string,
): UseMutationResult<OpenAlignmentMatrixResponse, ApiError, OpenAlignmentMatrixInput> {
  const queryClient = useQueryClient();

  return useMutation<OpenAlignmentMatrixResponse, ApiError, OpenAlignmentMatrixInput>({
    mutationFn: (input) => openAlignmentMatrix(input),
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
