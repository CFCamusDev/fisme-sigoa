import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';
import type { DownloadMinutesPdfInput, DownloadMinutesPdfResult } from './download-minutes-pdf';

/** Descarga el archivo PDF firmado originalmente (HU-096, T-096-31, CA13). */
export async function downloadMinutesSignedPdf(
  input: DownloadMinutesPdfInput,
): Promise<DownloadMinutesPdfResult> {
  const fallbackFileName = input.fallbackFileName ?? 'acta-firmada.pdf';
  try {
    const response = await apiClient.get<Blob>(
      `/minutes/${encodeURIComponent(input.minutesId)}/signed-pdf`,
      {
        responseType: 'blob',
      },
    );

    const contentDisposition = response.headers['content-disposition'] as string | undefined;
    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(contentDisposition, fallbackFileName),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar el acta firmada.');
  }
}
