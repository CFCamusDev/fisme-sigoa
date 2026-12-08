import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SaveInstrumentCriteriaResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  saveInstrumentCriteria,
  type SaveInstrumentCriteriaParams,
} from '../api/save-instrument-criteria';
import { indicatorKeys } from './indicator-keys';
import { instrumentKeys } from './instrument-keys';

export function useSaveInstrumentCriteria(
  instrumentId: string,
  courseOfferingId?: string | null,
): UseMutationResult<SaveInstrumentCriteriaResponseDto, ApiError, SaveInstrumentCriteriaParams> {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: instrumentKeys.detail(instrumentId),
    });
    void queryClient.invalidateQueries({
      queryKey: indicatorKeys.mapping(instrumentId),
    });
    if (courseOfferingId) {
      void queryClient.invalidateQueries({
        queryKey: instrumentKeys.byOffering(courseOfferingId),
      });
    }
  };

  return useMutation<SaveInstrumentCriteriaResponseDto, ApiError, SaveInstrumentCriteriaParams>({
    mutationFn: (params) => saveInstrumentCriteria(params),
    retry: false,
    onSuccess: (result) => {
      queryClient.setQueryData(instrumentKeys.detail(instrumentId), result.instrument);
      invalidate();
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        invalidate();
      }
    },
  });
}
