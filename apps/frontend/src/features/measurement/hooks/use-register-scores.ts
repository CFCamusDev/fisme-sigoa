import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { StudentRecordResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { registerScores, type RegisterScoresParams } from '../api/register-scores';
import { measurementKeys } from './measurement-keys';

export function useRegisterScores(): UseMutationResult<
  StudentRecordResponseDto,
  ApiError,
  RegisterScoresParams
> {
  const queryClient = useQueryClient();

  const invalidate = (measurementId: string) => {
    void queryClient.invalidateQueries({ queryKey: measurementKeys.detail(measurementId) });
    void queryClient.invalidateQueries({ queryKey: measurementKeys.all });
  };

  return useMutation<StudentRecordResponseDto, ApiError, RegisterScoresParams>({
    mutationFn: (params) => {
      const contentKey = JSON.stringify({
        scores: params.scores,
        teacherComment: params.teacherComment ?? null,
      });
      const key = `register-scores:${params.measurementId}:${params.studentId}:${contentKey}`;
      return shareInFlight(key, () => registerScores(params));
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
