import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { MinutesDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getSessionMinutes } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';

/** Acta de la sesión; los datos son `null` cuando todavía no existe. */
export function useSessionMinutes(
  sessionId: string | undefined,
): UseQueryResult<MinutesDto | null, ApiError> {
  return useQuery<MinutesDto | null, ApiError>({
    queryKey: minutesKeys.bySession(sessionId ?? ''),
    queryFn: () => getSessionMinutes(sessionId!),
    enabled: Boolean(sessionId),
    staleTime: 0,
    // El aviso del Comité cambia en otra pantalla: se revalida al volver (HU-092, D8).
    refetchOnMount: 'always',
    retry: false,
  });
}
