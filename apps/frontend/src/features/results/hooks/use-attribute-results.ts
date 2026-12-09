import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AttributeResultsResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAttributeResults } from '../api/get-attribute-results';
import { resultsKeys } from './results-keys';

const STALE_TIME_MS = 60_000;

/**
 * Único punto de entrada de la primera lectura (que persiste la versión 1): la clave por semestre
 * hace que N montajes, incluido `<StrictMode>`, compartan una sola petición. Los 4xx no se reintentan
 * (`shouldRetryQuery`).
 */
export function useAttributeResults(
  semester: string | undefined,
): UseQueryResult<AttributeResultsResponseDto, ApiError> {
  return useQuery<AttributeResultsResponseDto, ApiError>({
    queryKey: resultsKeys.bySemester(semester ?? ''),
    queryFn: () => getAttributeResults(semester ?? ''),
    enabled: Boolean(semester),
    staleTime: STALE_TIME_MS,
    refetchOnWindowFocus: false,
  });
}
