import { apiClient } from '@/lib/axios';
import { parseFileNameFromDisposition, toBlobApiError } from '@/lib/blob-download';

export interface DownloadCourseImportTemplateResult {
  readonly blob: Blob;
  readonly fileName: string;
}

/** Descarga la plantilla Excel para importar cursos de un plan de estudios. */
export async function downloadCourseImportTemplate(): Promise<DownloadCourseImportTemplateResult> {
  const fallbackFileName = 'plantilla-cursos.xlsx';
  try {
    const response = await apiClient.get<Blob>('/study-plans/courses/excel-template', {
      responseType: 'blob',
    });

    const contentDisposition = response.headers['content-disposition'] as string | undefined;
    return {
      blob: response.data,
      fileName: parseFileNameFromDisposition(contentDisposition, fallbackFileName),
    };
  } catch (error) {
    return toBlobApiError(error, 'No se pudo descargar la plantilla Excel de cursos.');
  }
}
