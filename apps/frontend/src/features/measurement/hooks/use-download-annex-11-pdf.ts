import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import { downloadAnnex11Pdf, type DownloadAnnex11PdfResult } from '../api/download-annex-11-pdf';

export function useDownloadAnnex11Pdf(): UseMutationResult<
  DownloadAnnex11PdfResult,
  ApiError,
  string
> {
  return useMutation<DownloadAnnex11PdfResult, ApiError, string>({
    mutationFn: (measurementId) => downloadAnnex11Pdf(measurementId),
    retry: false,
  });
}
