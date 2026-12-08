import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { Annex11ResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAnnex11 } from '../api/get-annex-11';
import { measurementKeys } from './measurement-keys';

/** Procesamiento del Anexo 11 de una medición revisada; una sola petición por medición. */
export function useAnnex11(measurementId: string): UseQueryResult<Annex11ResponseDto, ApiError> {
  return useQuery<Annex11ResponseDto, ApiError>({
    queryKey: measurementKeys.annex11(measurementId),
    queryFn: () => getAnnex11(measurementId),
    enabled: measurementId.length > 0,
    retry: (failureCount, error) => {
      if (error.status === 403 || error.status === 404 || error.status === 409) {
        return false;
      }
      return failureCount < 1;
    },
  });
}
