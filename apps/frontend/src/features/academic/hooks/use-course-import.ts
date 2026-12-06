import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { ImportCoursesResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { confirmCourseImport } from '../api/confirm-course-import';
import {
  downloadCourseImportTemplate,
  type DownloadCourseImportTemplateResult,
} from '../api/download-course-import-template';
import { previewCourseImport, type CourseImportFileInput } from '../api/preview-course-import';
import { courseKeys } from './course-keys';

export interface UseCourseImportResult {
  readonly preview: UseMutationResult<ImportCoursesResponse, ApiError, CourseImportFileInput>;
  readonly confirm: UseMutationResult<ImportCoursesResponse, ApiError, CourseImportFileInput>;
  readonly downloadTemplate: UseMutationResult<DownloadCourseImportTemplateResult, ApiError, void>;
}

/**
 * Hooks para el flujo completo de importación Excel de cursos (plantilla, vista previa
 * y confirmación). Solo la confirmación invalida el listado del plan.
 */
export function useCourseImport(): UseCourseImportResult {
  const queryClient = useQueryClient();

  const preview = useMutation<ImportCoursesResponse, ApiError, CourseImportFileInput>({
    mutationFn: (input) => previewCourseImport(input),
    retry: false,
  });

  const confirm = useMutation<ImportCoursesResponse, ApiError, CourseImportFileInput>({
    mutationFn: (input) => confirmCourseImport(input),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: courseKeys.byPlan(variables.studyPlanId) });
    },
  });

  const downloadTemplate = useMutation<DownloadCourseImportTemplateResult, ApiError, void>({
    mutationFn: () => downloadCourseImportTemplate(),
    retry: false,
  });

  return { preview, confirm, downloadTemplate };
}
