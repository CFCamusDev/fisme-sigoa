import {
  COURSE_IMPORT_XLSX_MIME,
  importCoursesResponseSchema,
  type ImportCoursesResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface CourseImportFileInput {
  readonly studyPlanId: string;
  readonly file: File;
}

/** Sube un archivo Excel para previsualizar la importación de cursos sin guardar cambios. */
export async function previewCourseImport(
  input: CourseImportFileInput,
): Promise<ImportCoursesResponse> {
  const response = await apiClient.post<unknown>(
    `/study-plans/${encodeURIComponent(input.studyPlanId)}/courses/import`,
    input.file,
    {
      params: { mode: 'preview' },
      headers: {
        'Content-Type': COURSE_IMPORT_XLSX_MIME,
      },
    },
  );
  return importCoursesResponseSchema.parse(response.data);
}
