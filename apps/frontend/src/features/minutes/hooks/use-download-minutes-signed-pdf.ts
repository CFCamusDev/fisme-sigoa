import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import type {
  DownloadMinutesPdfInput,
  DownloadMinutesPdfResult,
} from '../api/download-minutes-pdf';
import { downloadMinutesSignedPdf } from '../api/download-minutes-signed-pdf';

export function useDownloadMinutesSignedPdf(): UseMutationResult<
  DownloadMinutesPdfResult,
  ApiError,
  DownloadMinutesPdfInput
> {
  return useMutation<DownloadMinutesPdfResult, ApiError, DownloadMinutesPdfInput>({
    mutationFn: (input) =>
      shareInFlight(`minutes-signed-pdf:${input.minutesId}`, () => downloadMinutesSignedPdf(input)),
    retry: false,
  });
}
