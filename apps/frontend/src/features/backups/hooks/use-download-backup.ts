import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import { saveBlobFile } from '@/lib/blob-download';
import { shareInFlight } from '@/lib/shared-in-flight';
import { downloadBackup, type DownloadBackupResult } from '../api/download-backup';

/**
 * Descarga de un backup (HU-072, CA2). Punto de entrada único por backup: un doble clic comparte
 * la misma petición y el archivo se guarda una sola vez; no reintenta automáticamente.
 */
export function useDownloadBackup(): UseMutationResult<DownloadBackupResult, ApiError, string> {
  return useMutation<DownloadBackupResult, ApiError, string>({
    mutationFn: (id) =>
      shareInFlight(`backups:download:${id}`, async () => {
        const result = await downloadBackup(id);
        saveBlobFile(result.blob, result.fileName);
        return result;
      }),
    retry: false,
  });
}
