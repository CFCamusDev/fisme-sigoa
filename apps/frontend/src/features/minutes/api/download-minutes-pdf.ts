import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadMinutesPdfInput {
  readonly minutesId: string;
  readonly fallbackFileName?: string;
}

export interface DownloadMinutesPdfResult {
  readonly blob: Blob;
  readonly fileName: string;
}

/** Descarga el PDF oficial del acta desde su versión de plantilla (HU-047, RF-047). */
export async function downloadMinutesPdf(
  input: DownloadMinutesPdfInput,
): Promise<DownloadMinutesPdfResult> {
  const fallbackFileName = input.fallbackFileName ?? 'acta.pdf';
  try {
    const response = await apiClient.get<Blob>(
      `/minutes/${encodeURIComponent(input.minutesId)}/pdf`,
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
    return toBlobApiError(error, 'No se pudo descargar el PDF del acta.');
  }
}
