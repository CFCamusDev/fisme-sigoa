import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { StudentRecordResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { markNotEvaluated, type MarkNotEvaluatedParams } from '../api/mark-not-evaluated';
import { measurementKeys } from './measurement-keys';

export function useMarkNotEvaluated(): UseMutationResult<
  StudentRecordResponseDto,
  ApiError,
  MarkNotEvaluatedParams
> {
  const queryClient = useQueryClient();

  const invalidate = (measurementId: string) => {
    void queryClient.invalidateQueries({ queryKey: measurementKeys.detail(measurementId) });
    void queryClient.invalidateQueries({ queryKey: measurementKeys.all });
  };

  return useMutation<StudentRecordResponseDto, ApiError, MarkNotEvaluatedParams>({
    mutationFn: (params) => {
      const contentKey = JSON.stringify({
        reason: params.reason,
        detail: params.detail ?? null,
        teacherComment: params.teacherComment ?? null,
      });
      const key = `mark-not-evaluated:${params.measurementId}:${params.studentId}:${contentKey}`;
      return shareInFlight(key, () => markNotEvaluated(params));
    },
    retry: false,
    onSuccess: (result) => {
      invalidate(result.measurementId);
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        invalidate(variables.measurementId);
      }
    },
  });
}
