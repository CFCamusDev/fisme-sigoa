import { useCallback, useRef } from 'react';
import {
  useMutation,
  useQueryClient,
  type MutationFunction,
  type UseMutationResult,
} from '@tanstack/react-query';
import type { InstrumentTransitionResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { instrumentKeys } from './instrument-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useInstrumentTransitionMutation<TParams extends { readonly instrumentId: string }>(
  mutationFn: MutationFunction<InstrumentTransitionResponseDto, TParams>,
): UseMutationResult<InstrumentTransitionResponseDto, ApiError, TParams> {
  const queryClient = useQueryClient();
  const inFlightRef = useRef<Promise<InstrumentTransitionResponseDto> | null>(null);

  const invalidate = (instrumentId: string) => {
    void queryClient.invalidateQueries({ queryKey: instrumentKeys.detail(instrumentId) });
    void queryClient.invalidateQueries({ queryKey: instrumentKeys.all });
  };

  const mutation = useMutation<InstrumentTransitionResponseDto, ApiError, TParams>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn,
    retry: false,
    onSuccess: (result) => {
      invalidate(result.id);
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        invalidate(variables.instrumentId);
      }
    },
  });

  const { mutateAsync, isPending } = mutation;

  const guardedMutateAsync = useCallback(
    (...args: Parameters<typeof mutation.mutateAsync>) => {
      if (inFlightRef.current) {
        return inFlightRef.current;
      }
      const promise = mutateAsync(...args).finally(() => {
        inFlightRef.current = null;
      });
      inFlightRef.current = promise;
      return promise;
    },
    [mutateAsync],
  );

  const guardedMutate = useCallback(
    (...args: Parameters<typeof mutation.mutate>) => {
      if (inFlightRef.current || isPending) {
        return;
      }
      void guardedMutateAsync(...args).catch(() => undefined);
    },
    [guardedMutateAsync, isPending],
  );

  return {
    ...mutation,
    mutate: guardedMutate as typeof mutation.mutate,
    mutateAsync: guardedMutateAsync as typeof mutation.mutateAsync,
  };
}
