import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  PENDING_REVIEW_DEFAULT_PAGE,
  type MeasurementTransitionResponseDto,
  type PendingReviewMeasurementsResponseDto,
} from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  listPendingReviewMeasurements,
  returnMeasurement,
  reviewMeasurement,
  submitMeasurement,
  type ReturnMeasurementParams,
  type ReviewMeasurementParams,
  type SubmitMeasurementParams,
} from '../api/measurement-transitions';
import { measurementKeys } from './measurement-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

/** Una sola petición por medición y acción aunque varios llamadores coincidan (RF-059). */
function useTransitionMutation<TParams extends { readonly measurementId: string }>(
  action: 'submit' | 'return' | 'review',
  request: (params: TParams) => Promise<MeasurementTransitionResponseDto>,
  keyOf: (params: TParams) => string,
): UseMutationResult<MeasurementTransitionResponseDto, ApiError, TParams> {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: measurementKeys.all });
  };

  return useMutation<MeasurementTransitionResponseDto, ApiError, TParams>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (params) =>
      shareInFlight(`measurement-${action}:${params.measurementId}:${keyOf(params)}`, () =>
        request(params),
      ),
    retry: false,
    onSuccess: invalidate,
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        invalidate();
      }
    },
  });
}

export function useSubmitMeasurement(): UseMutationResult<
  MeasurementTransitionResponseDto,
  ApiError,
  SubmitMeasurementParams
> {
  return useTransitionMutation('submit', submitMeasurement, () => '');
}

export function useReturnMeasurement(): UseMutationResult<
  MeasurementTransitionResponseDto,
  ApiError,
  ReturnMeasurementParams
> {
  return useTransitionMutation('return', returnMeasurement, (params) => params.observations);
}

export function useReviewMeasurement(): UseMutationResult<
  MeasurementTransitionResponseDto,
  ApiError,
  ReviewMeasurementParams
> {
  return useTransitionMutation('review', reviewMeasurement, () => '');
}

export function usePendingReviewMeasurements(
  page = PENDING_REVIEW_DEFAULT_PAGE,
): UseQueryResult<PendingReviewMeasurementsResponseDto, ApiError> {
  return useQuery<PendingReviewMeasurementsResponseDto, ApiError>({
    queryKey: [...measurementKeys.all, 'pending-review', page],
    queryFn: () => listPendingReviewMeasurements({ page }),
  });
}
