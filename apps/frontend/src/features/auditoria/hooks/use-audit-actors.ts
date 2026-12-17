import { useEffect, useState } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AuditActorsResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAuditActors } from '../api/get-audit-actors';
import { auditKeys } from './audit-keys';

const SEARCH_DEBOUNCE_MS = 300;

/**
 * Busca actores de auditoría por nombre con debounce de 300 ms (HU-096, T-096-46).
 */
export function useAuditActors(
  search: string,
  enabled = true,
): UseQueryResult<AuditActorsResponseDto, ApiError> {
  const trimmed = search.trim();
  const [debouncedSearch, setDebouncedSearch] = useState(trimmed);

  useEffect(() => {
    if (!trimmed) {
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const activeSearch = trimmed === '' ? '' : debouncedSearch;

  return useQuery<AuditActorsResponseDto, ApiError>({
    queryKey: auditKeys.actors(activeSearch),
    queryFn: () => getAuditActors({ search: activeSearch, limit: 20 }),
    enabled,
    refetchOnWindowFocus: false,
  });
}
