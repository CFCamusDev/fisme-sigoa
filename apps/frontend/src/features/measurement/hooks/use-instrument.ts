import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { InstrumentDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getInstrument } from '../api/get-instrument';
import { instrumentKeys } from './instrument-keys';

export function useInstrument(instrumentId: string): UseQueryResult<InstrumentDto, ApiError> {
  return useQuery<InstrumentDto, ApiError>({
    queryKey: instrumentKeys.detail(instrumentId),
    queryFn: () => getInstrument(instrumentId),
    enabled: instrumentId.length > 0,
  });
}
