import {
  ENROLLMENT_IMPORT_XLSX_MIME,
  importEnrollmentResponseSchema,
  type ImportEnrollmentResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';
import type { EnrollmentImportFileInput } from './preview-enrollment-import';

/** Confirma la importación de matrícula de un archivo Excel previamente validado. */
export async function confirmEnrollmentImport(
  input: EnrollmentImportFileInput,
): Promise<ImportEnrollmentResponseDto> {
  const response = await apiClient.post<unknown>(
    `/course-offerings/${encodeURIComponent(input.courseOfferingId)}/enrollments/import`,
    input.file,
    {
      params: { mode: 'confirm' },
      headers: {
        'Content-Type': ENROLLMENT_IMPORT_XLSX_MIME,
      },
    },
  );
  return importEnrollmentResponseSchema.parse(response.data);
}
