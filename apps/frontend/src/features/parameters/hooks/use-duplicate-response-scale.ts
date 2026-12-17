import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { DuplicateResponseScaleRequest, ResponseScaleDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { duplicateResponseScale } from '../api/duplicate-response-scale';
import { responseScaleKeys } from './response-scale-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export interface DuplicateResponseScaleVariables {
  readonly id: string;
  readonly body: DuplicateResponseScaleRequest;
}

export function useDuplicateResponseScale(): UseMutationResult<
  ResponseScaleDto,
  ApiError,
  DuplicateResponseScaleVariables
> {
  const queryClient = useQueryClient();

  return useMutation<ResponseScaleDto, ApiError, DuplicateResponseScaleVariables>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: ({ id, body }) => duplicateResponseScale(id, body),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: responseScaleKeys.all });
    },
  });
}
