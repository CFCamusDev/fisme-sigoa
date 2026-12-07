import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadEnrollmentImportTemplateResult {
  readonly blob: Blob;
  readonly fileName: string;
}

/** Descarga la plantilla Excel para importar matrícula de un curso del semestre. */
export async function downloadEnrollmentImportTemplate(): Promise<DownloadEnrollmentImportTemplateResult> {
  const fallbackFileName = 'plantilla-matricula.xlsx';
  try {
    const response = await apiClient.get<Blob>('/course-offerings/enrollments/excel-template', {
      responseType: 'blob',
    });

    const contentDisposition = response.headers['content-disposition'] as string | undefined;
    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(contentDisposition, fallbackFileName),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar la plantilla Excel de matrícula.');
  }
}
