import type { UseMutationResult } from '@tanstack/react-query';
import type { InstrumentTransitionResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { approveInstrument, type ApproveInstrumentParams } from '../api/approve-instrument';
import { useInstrumentTransitionMutation } from './use-instrument-transition';

export function useApproveInstrument(): UseMutationResult<
  InstrumentTransitionResponseDto,
  ApiError,
  ApproveInstrumentParams
> {
  return useInstrumentTransitionMutation(approveInstrument);
}
