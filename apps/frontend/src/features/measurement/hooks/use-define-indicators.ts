import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { DefineIndicatorsResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { defineIndicators, type DefineIndicatorsParams } from '../api/define-indicators';
import { indicatorKeys } from './indicator-keys';

export function useDefineIndicators(
  instrumentId: string,
): UseMutationResult<DefineIndicatorsResponseDto, ApiError, DefineIndicatorsParams> {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: indicatorKeys.mapping(instrumentId),
    });
  };

  return useMutation<DefineIndicatorsResponseDto, ApiError, DefineIndicatorsParams>({
    mutationFn: (params) => defineIndicators(params),
    retry: false,
    onSuccess: (result) => {
      queryClient.setQueryData(indicatorKeys.mapping(instrumentId), result.mapping);
      invalidate();
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        invalidate();
      }
    },
  });
}
