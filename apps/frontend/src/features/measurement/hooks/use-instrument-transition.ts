import { useCallback, useRef } from 'react';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { InstrumentTransitionResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { instrumentKeys } from './instrument-keys';

export function useInstrumentTransitionMutation<TParams extends { readonly instrumentId: string }>(
  mutationFn: (params: TParams) => Promise<InstrumentTransitionResponseDto>,
): UseMutationResult<InstrumentTransitionResponseDto, ApiError, TParams> {
  const queryClient = useQueryClient();
  const inFlightRef = useRef<Promise<InstrumentTransitionResponseDto> | null>(null);

  const invalidate = (instrumentId: string) => {
    void queryClient.invalidateQueries({ queryKey: instrumentKeys.detail(instrumentId) });
    void queryClient.invalidateQueries({ queryKey: instrumentKeys.all });
  };

  const mutation = useMutation<InstrumentTransitionResponseDto, ApiError, TParams>({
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

  const guardedMutateAsync = useCallback<typeof mutation.mutateAsync>(
    (variables, options) => {
      if (inFlightRef.current) {
        return inFlightRef.current;
      }
      const promise = mutation.mutateAsync(variables, options).finally(() => {
        inFlightRef.current = null;
      });
      inFlightRef.current = promise;
      return promise;
    },
    [mutation],
  );

  const guardedMutate = useCallback<typeof mutation.mutate>(
    (variables, options) => {
      if (inFlightRef.current || mutation.isPending) {
        return;
      }
      void guardedMutateAsync(variables, options).catch(() => undefined);
    },
    [guardedMutateAsync, mutation.isPending],
  );

  return {
    ...mutation,
    mutate: guardedMutate,
    mutateAsync: guardedMutateAsync,
  };
}
