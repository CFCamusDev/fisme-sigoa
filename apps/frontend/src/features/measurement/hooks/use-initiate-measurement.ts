import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { InitiateMeasurementResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { initiateMeasurement, type InitiateMeasurementParams } from '../api/initiate-measurement';
import { measurementKeys } from './measurement-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useInitiateMeasurement(): UseMutationResult<
  InitiateMeasurementResponseDto,
  ApiError,
  InitiateMeasurementParams
> {
  const queryClient = useQueryClient();

  const invalidate = (courseOfferingId: string, measurementId?: string) => {
    if (measurementId) {
      void queryClient.invalidateQueries({ queryKey: measurementKeys.detail(measurementId) });
    }
    void queryClient.invalidateQueries({ queryKey: measurementKeys.byOffering(courseOfferingId) });
    void queryClient.invalidateQueries({ queryKey: measurementKeys.all });
  };

  return useMutation<InitiateMeasurementResponseDto, ApiError, InitiateMeasurementParams>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (params) => {
      const key = `initiate-measurement:${params.courseOfferingId}:${params.instrumentId}`;
      return shareInFlight(key, () => initiateMeasurement(params));
    },
    retry: false,
    onSuccess: (result) => {
      invalidate(result.measurement.courseOfferingId, result.measurement.id);
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        invalidate(variables.courseOfferingId);
      }
    },
  });
}
