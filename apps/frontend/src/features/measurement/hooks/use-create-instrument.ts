import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CreateInstrumentRequestDto, InstrumentDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { createInstrument } from '../api/create-instrument';
import { instrumentKeys } from './instrument-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useCreateInstrument(
  courseOfferingId: string,
): UseMutationResult<InstrumentDto, ApiError, CreateInstrumentRequestDto> {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: instrumentKeys.byOffering(courseOfferingId),
    });
  };

  return useMutation<InstrumentDto, ApiError, CreateInstrumentRequestDto>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (body) => createInstrument(body),
    retry: false,
    onSuccess: (created) => {
      queryClient.setQueryData(instrumentKeys.detail(created.id), created);
      invalidate();
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        invalidate();
      }
    },
  });
}
