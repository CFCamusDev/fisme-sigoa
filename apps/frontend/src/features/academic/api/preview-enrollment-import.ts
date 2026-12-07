import {
  ENROLLMENT_IMPORT_XLSX_MIME,
  importEnrollmentResponseSchema,
  type ImportEnrollmentResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface EnrollmentImportFileInput {
  readonly courseOfferingId: string;
  readonly file: File;
}

/** Sube un archivo Excel para previsualizar la importación de matrícula sin guardar cambios. */
export async function previewEnrollmentImport(
  input: EnrollmentImportFileInput,
): Promise<ImportEnrollmentResponseDto> {
  const response = await apiClient.post<unknown>(
    `/course-offerings/${encodeURIComponent(input.courseOfferingId)}/enrollments/import`,
    input.file,
    {
      params: { mode: 'preview' },
      headers: {
        'Content-Type': ENROLLMENT_IMPORT_XLSX_MIME,
      },
    },
  );
  return importEnrollmentResponseSchema.parse(response.data);
}
