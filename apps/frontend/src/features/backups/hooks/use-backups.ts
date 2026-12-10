import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { BackupPageDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getBackups, type GetBackupsParams } from '../api/get-backups';
import { backupKeys } from './backup-keys';

/** Intervalo con que se vuelve a consultar mientras haya un backup en curso. */
export const BACKUPS_POLL_INTERVAL_MS = 3000;

export interface UseBackupsOptions {
  /** Intervalo de sondeo mientras hay un backup `IN_PROGRESS`; ajustable para las pruebas. */
  readonly pollIntervalMs?: number;
}

/**
 * Historial de backups (HU-072). Solo lectura: TanStack Query comparte la petición en vuelo por
 * clave; el sondeo se activa únicamente mientras exista un backup en curso y se detiene solo.
 */
export function useBackups(
  params: GetBackupsParams = {},
  options: UseBackupsOptions = {},
): UseQueryResult<BackupPageDto, ApiError> {
  const pollIntervalMs = options.pollIntervalMs ?? BACKUPS_POLL_INTERVAL_MS;
  return useQuery<BackupPageDto, ApiError>({
    queryKey: backupKeys.list(params),
    queryFn: () => getBackups(params),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.status === 'IN_PROGRESS')
        ? pollIntervalMs
        : false,
  });
}
