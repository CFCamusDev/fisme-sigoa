import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { BackupDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { executeBackup } from '../api/execute-backup';
import { backupKeys } from './backup-keys';

/**
 * Único punto de entrada para iniciar un backup manual (HU-072, D5): N llamadores simultáneos
 * comparten una sola petición, y la interfaz deshabilita el botón mientras `isPending`. Tanto con
 * éxito como con 409 (ya hay uno en curso) se vuelve a consultar el historial.
 */
export function useExecuteBackup(): UseMutationResult<BackupDto, ApiError, void> {
  const queryClient = useQueryClient();
  return useMutation<BackupDto, ApiError, void>({
    mutationFn: () => shareInFlight('backups:execute', () => executeBackup()),
    retry: false,
    onSettled: () => queryClient.invalidateQueries({ queryKey: backupKeys.all }),
  });
}
