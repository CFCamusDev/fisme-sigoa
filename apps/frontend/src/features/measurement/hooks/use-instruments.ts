import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ListInstrumentsResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listInstruments } from '../api/list-instruments';
import { instrumentKeys } from './instrument-keys';

export function useOfferingInstruments(
  courseOfferingId: string,
): UseQueryResult<ListInstrumentsResponseDto, ApiError> {
  return useQuery<ListInstrumentsResponseDto, ApiError>({
    queryKey: instrumentKeys.byOffering(courseOfferingId),
    queryFn: () => listInstruments({ courseOfferingId }),
    enabled: courseOfferingId.length > 0,
  });
}

export function useExampleInstruments(
  enabled = true,
): UseQueryResult<ListInstrumentsResponseDto, ApiError> {
  return useQuery<ListInstrumentsResponseDto, ApiError>({
    queryKey: instrumentKeys.examples(),
    queryFn: () => listInstruments({ examples: true }),
    enabled,
  });
}
