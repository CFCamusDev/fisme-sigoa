import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadAlignmentMatrixPdfResult {
  readonly blob: Blob;
  readonly fileName: string;
}

export async function downloadAlignmentMatrixPdf(
  matrixId: string,
): Promise<DownloadAlignmentMatrixPdfResult> {
  const fallbackFileName = 'anexo-8-matriz-alineamiento.pdf';
  try {
    const response = await apiClient.get<Blob>(
      `/alignment-matrices/${encodeURIComponent(matrixId)}/pdf`,
      { responseType: 'blob' },
    );

    const contentDisposition = response.headers['content-disposition'] as string | undefined;
    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(contentDisposition, fallbackFileName),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar el PDF del Anexo 8.');
  }
}
