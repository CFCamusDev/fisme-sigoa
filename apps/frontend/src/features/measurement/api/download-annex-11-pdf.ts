import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadAnnex11PdfResult {
  readonly blob: Blob;
  readonly fileName: string;
}

export async function downloadAnnex11Pdf(measurementId: string): Promise<DownloadAnnex11PdfResult> {
  const fallbackFileName = 'anexo-11-procesamiento-medicion.pdf';
  try {
    const response = await apiClient.get<Blob>(
      `/measurements/${encodeURIComponent(measurementId)}/annex-11/pdf`,
      { responseType: 'blob' },
    );

    const contentDisposition = response.headers['content-disposition'] as string | undefined;
    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(contentDisposition, fallbackFileName),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar el PDF del Anexo 11.');
  }
}
