import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { IndicatorMappingDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getIndicatorMapping } from '../api/get-indicator-mapping';
import { indicatorKeys } from './indicator-keys';

export function useIndicatorMapping(
  instrumentId: string,
): UseQueryResult<IndicatorMappingDto, ApiError> {
  return useQuery<IndicatorMappingDto, ApiError>({
    queryKey: indicatorKeys.mapping(instrumentId),
    queryFn: () => getIndicatorMapping(instrumentId),
    enabled: instrumentId.length > 0,
  });
}
