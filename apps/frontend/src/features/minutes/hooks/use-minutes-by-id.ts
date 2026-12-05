import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { MinutesDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getMinutesById } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';

/** Acta por su id en cualquier estado, p. ej. una original Anulada (HU-046, CA2). */
export function useMinutesById(
  minutesId: string | undefined,
): UseQueryResult<MinutesDto, ApiError> {
  return useQuery<MinutesDto, ApiError>({
    queryKey: minutesKeys.byId(minutesId ?? ''),
    queryFn: () => getMinutesById(minutesId!),
    enabled: Boolean(minutesId),
    staleTime: 0,
    retry: false,
  });
}
