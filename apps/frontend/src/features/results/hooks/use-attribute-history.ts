import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AttributeHistoryResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAttributeHistory } from '../api/get-attribute-history';
import { resultsKeys } from './results-keys';

const STALE_TIME_MS = 60_000;

/** Serie por semestre de un AG (HU-063): solo lectura; los 4xx no se reintentan. */
export function useAttributeHistory(
  attributeId: string | undefined,
): UseQueryResult<AttributeHistoryResponseDto, ApiError> {
  return useQuery<AttributeHistoryResponseDto, ApiError>({
    queryKey: resultsKeys.history(attributeId ?? ''),
    queryFn: () => getAttributeHistory(attributeId ?? ''),
    enabled: Boolean(attributeId),
    staleTime: STALE_TIME_MS,
    refetchOnWindowFocus: false,
  });
}
