import {
  COURSE_IMPORT_XLSX_MIME,
  importCoursesResponseSchema,
  type ImportCoursesResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';
import type { CourseImportFileInput } from './preview-course-import';

/** Sube un archivo Excel para confirmar e importar los cursos válidos del plan. */
export async function confirmCourseImport(
  input: CourseImportFileInput,
): Promise<ImportCoursesResponse> {
  const response = await apiClient.post<unknown>(
    `/study-plans/${encodeURIComponent(input.studyPlanId)}/courses/import`,
    input.file,
    {
      params: { mode: 'confirm' },
      headers: {
        'Content-Type': COURSE_IMPORT_XLSX_MIME,
      },
    },
  );
  return importCoursesResponseSchema.parse(response.data);
}
