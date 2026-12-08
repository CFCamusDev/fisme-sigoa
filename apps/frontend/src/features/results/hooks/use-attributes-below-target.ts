import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AttributesBelowTargetResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAttributesBelowTarget } from '../api/get-attributes-below-target';
import { resultsKeys } from './results-keys';

const STALE_TIME_MS = 60_000;

/**
 * AG bajo la meta (HU-062). Es de solo lectura, pero solo ve lo ya guardado: se habilita con
 * `enabled` cuando la consulta principal ya devolvió resultados (D3 del plan).
 */
export function useAttributesBelowTarget(
  semester: string | undefined,
  enabled: boolean,
): UseQueryResult<AttributesBelowTargetResponseDto, ApiError> {
  return useQuery<AttributesBelowTargetResponseDto, ApiError>({
    queryKey: resultsKeys.belowTarget(semester ?? ''),
    queryFn: () => getAttributesBelowTarget(semester ?? ''),
    enabled: Boolean(semester) && enabled,
    staleTime: STALE_TIME_MS,
    refetchOnWindowFocus: false,
  });
}
