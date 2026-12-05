import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  downloadMinutesPdf,
  type DownloadMinutesPdfInput,
  type DownloadMinutesPdfResult,
} from '../api/download-minutes-pdf';

export function useDownloadMinutesPdf(): UseMutationResult<
  DownloadMinutesPdfResult,
  ApiError,
  DownloadMinutesPdfInput
> {
  return useMutation<DownloadMinutesPdfResult, ApiError, DownloadMinutesPdfInput>({
    mutationFn: (input) =>
      shareInFlight(`minutes-pdf:${input.minutesId}`, () => downloadMinutesPdf(input)),
    retry: false,
  });
}
