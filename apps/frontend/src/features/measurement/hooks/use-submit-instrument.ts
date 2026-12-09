import type { UseMutationResult } from '@tanstack/react-query';
import type { InstrumentTransitionResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { submitInstrument, type SubmitInstrumentParams } from '../api/submit-instrument';
import { useInstrumentTransitionMutation } from './use-instrument-transition';

export function useSubmitInstrument(): UseMutationResult<
  InstrumentTransitionResponseDto,
  ApiError,
  SubmitInstrumentParams
> {
  return useInstrumentTransitionMutation(submitInstrument);
}
