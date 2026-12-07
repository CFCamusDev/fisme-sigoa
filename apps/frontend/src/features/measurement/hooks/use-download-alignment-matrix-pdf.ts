import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import {
  downloadAlignmentMatrixPdf,
  type DownloadAlignmentMatrixPdfResult,
} from '../api/download-alignment-matrix-pdf';

export function useDownloadAlignmentMatrixPdf(): UseMutationResult<
  DownloadAlignmentMatrixPdfResult,
  ApiError,
  string
> {
  return useMutation<DownloadAlignmentMatrixPdfResult, ApiError, string>({
    mutationFn: (matrixId) => downloadAlignmentMatrixPdf(matrixId),
    retry: false,
  });
}
