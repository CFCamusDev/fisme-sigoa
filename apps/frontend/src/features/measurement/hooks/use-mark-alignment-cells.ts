import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { MarkAlignmentCellsResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { markAlignmentCells, type MarkAlignmentCellsParams } from '../api/mark-alignment-cells';
import { alignmentMatrixKeys } from './alignment-matrix-keys';

export function useMarkAlignmentCells(
  studyPlanId: string,
): UseMutationResult<MarkAlignmentCellsResponse, ApiError, MarkAlignmentCellsParams> {
  const queryClient = useQueryClient();

  return useMutation<MarkAlignmentCellsResponse, ApiError, MarkAlignmentCellsParams>({
    mutationFn: (params) => markAlignmentCells(params),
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
