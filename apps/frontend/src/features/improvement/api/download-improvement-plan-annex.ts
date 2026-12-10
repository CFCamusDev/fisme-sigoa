import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadImprovementPlanAnnexResult {
  readonly blob: Blob;
  readonly fileName: string;
}

/** Descarga el Anexo 4 (PDF) de un plan de mejora (HU-068, RF-068). */
export async function downloadImprovementPlanAnnex(
  planId: string,
): Promise<DownloadImprovementPlanAnnexResult> {
  try {
    const response = await apiClient.get<Blob>(
      `/improvement-plans/${encodeURIComponent(planId)}/annex-4/pdf`,
      { responseType: 'blob' },
    );

    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(
        response.headers['content-disposition'] as string | undefined,
        'anexo-4-plan-de-mejora.pdf',
      ),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar el Anexo 4.');
  }
}
