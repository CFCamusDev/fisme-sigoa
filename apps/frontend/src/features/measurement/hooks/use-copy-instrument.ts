import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { InstrumentDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { copyInstrument, type CopyInstrumentParams } from '../api/copy-instrument';
import { instrumentKeys } from './instrument-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useCopyInstrument(
  courseOfferingId: string,
): UseMutationResult<InstrumentDto, ApiError, CopyInstrumentParams> {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: instrumentKeys.byOffering(courseOfferingId),
    });
  };

  return useMutation<InstrumentDto, ApiError, CopyInstrumentParams>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (params) => copyInstrument(params),
    retry: false,
    onSuccess: (copied) => {
      queryClient.setQueryData(instrumentKeys.detail(copied.id), copied);
      invalidate();
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        invalidate();
      }
    },
  });
}
