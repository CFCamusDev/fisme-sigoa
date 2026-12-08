import type { UseMutationResult } from '@tanstack/react-query';
import type { InstrumentTransitionResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { observeInstrument, type ObserveInstrumentParams } from '../api/observe-instrument';
import { useInstrumentTransitionMutation } from './use-instrument-transition';

export function useObserveInstrument(): UseMutationResult<
  InstrumentTransitionResponseDto,
  ApiError,
  ObserveInstrumentParams
> {
  return useInstrumentTransitionMutation(observeInstrument);
}
