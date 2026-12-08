import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { INSTRUMENT_LIST_DEFAULT_PAGE, type PendingInstrumentsResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listPendingInstruments } from '../api/list-pending-instruments';
import { instrumentKeys } from './instrument-keys';

export function usePendingInstruments(
  page = INSTRUMENT_LIST_DEFAULT_PAGE,
): UseQueryResult<PendingInstrumentsResponseDto, ApiError> {
  return useQuery<PendingInstrumentsResponseDto, ApiError>({
    queryKey: instrumentKeys.pending(page),
    queryFn: () => listPendingInstruments({ page }),
  });
}
