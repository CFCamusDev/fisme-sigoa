import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadBackupResult {
  readonly blob: Blob;
  readonly fileName: string;
}

/** Descarga el archivo comprimido de un backup completo (HU-072, RF-072, CA2). */
export async function downloadBackup(id: string): Promise<DownloadBackupResult> {
  try {
    const response = await apiClient.get<Blob>(`/backups/${encodeURIComponent(id)}/descarga`, {
      responseType: 'blob',
    });
    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(
        response.headers['content-disposition'] as string | undefined,
        'backup.sql.gz',
      ),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar el backup.');
  }
}
