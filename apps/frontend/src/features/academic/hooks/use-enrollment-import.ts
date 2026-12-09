import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { ImportEnrollmentResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { confirmEnrollmentImport } from '../api/confirm-enrollment-import';
import {
  downloadEnrollmentImportTemplate,
  type DownloadEnrollmentImportTemplateResult,
} from '../api/download-enrollment-import-template';
import {
  previewEnrollmentImport,
  type EnrollmentImportFileInput,
} from '../api/preview-enrollment-import';
import { enrollmentKeys } from './enrollment-keys';

export interface UseEnrollmentImportResult {
  readonly preview: UseMutationResult<
    ImportEnrollmentResponseDto,
    ApiError,
    EnrollmentImportFileInput
  >;
  readonly confirm: UseMutationResult<
    ImportEnrollmentResponseDto,
    ApiError,
    EnrollmentImportFileInput
  >;
  readonly downloadTemplate: UseMutationResult<
    DownloadEnrollmentImportTemplateResult,
    ApiError,
    void
  >;
}

/**
 * Hooks para el flujo completo de importación Excel de matrícula (plantilla, vista previa
 * y confirmación). Solo la confirmación invalida el listado del curso.
 */
export function useEnrollmentImport(): UseEnrollmentImportResult {
  const queryClient = useQueryClient();

  const preview = useMutation<ImportEnrollmentResponseDto, ApiError, EnrollmentImportFileInput>({
    mutationFn: (input) => previewEnrollmentImport(input),
    retry: false,
  });

  const confirm = useMutation<ImportEnrollmentResponseDto, ApiError, EnrollmentImportFileInput>({
    mutationFn: (input) => confirmEnrollmentImport(input),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: enrollmentKeys.byOffering(variables.courseOfferingId),
      });
    },
  });

  const downloadTemplate = useMutation<DownloadEnrollmentImportTemplateResult, ApiError, void>({
    mutationFn: () => downloadEnrollmentImportTemplate(),
    retry: false,
  });

  return { preview, confirm, downloadTemplate };
}
