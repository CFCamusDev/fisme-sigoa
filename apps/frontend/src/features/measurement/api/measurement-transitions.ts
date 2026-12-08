import {
  measurementTransitionResponseSchema,
  pendingReviewMeasurementsResponseSchema,
  PENDING_REVIEW_DEFAULT_PAGE,
  PENDING_REVIEW_DEFAULT_PAGE_SIZE,
  type MeasurementTransitionResponseDto,
  type PendingReviewMeasurementsResponseDto,
  type ReturnMeasurementRequestDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface SubmitMeasurementParams {
  readonly measurementId: string;
}

export interface ReviewMeasurementParams {
  readonly measurementId: string;
}

export interface ReturnMeasurementParams extends ReturnMeasurementRequestDto {
  readonly measurementId: string;
}

export interface ListPendingReviewMeasurementsParams {
  readonly page?: number;
  readonly pageSize?: number;
}

function transitionPath(measurementId: string, action: 'submit' | 'return' | 'review'): string {
  return `/measurements/${encodeURIComponent(measurementId)}/${action}`;
}

export async function submitMeasurement({
  measurementId,
}: SubmitMeasurementParams): Promise<MeasurementTransitionResponseDto> {
  const response = await apiClient.post<unknown>(transitionPath(measurementId, 'submit'), {});
  return measurementTransitionResponseSchema.parse(response.data);
}

export async function returnMeasurement({
  measurementId,
  observations,
}: ReturnMeasurementParams): Promise<MeasurementTransitionResponseDto> {
  const response = await apiClient.post<unknown>(transitionPath(measurementId, 'return'), {
    observations,
  });
  return measurementTransitionResponseSchema.parse(response.data);
}

export async function reviewMeasurement({
  measurementId,
}: ReviewMeasurementParams): Promise<MeasurementTransitionResponseDto> {
  const response = await apiClient.post<unknown>(transitionPath(measurementId, 'review'), {});
  return measurementTransitionResponseSchema.parse(response.data);
}

export async function listPendingReviewMeasurements(
  params: ListPendingReviewMeasurementsParams = {},
): Promise<PendingReviewMeasurementsResponseDto> {
  const response = await apiClient.get<unknown>('/measurements/pending-review', {
    params: {
      page: params.page ?? PENDING_REVIEW_DEFAULT_PAGE,
      pageSize: params.pageSize ?? PENDING_REVIEW_DEFAULT_PAGE_SIZE,
    },
  });
  return pendingReviewMeasurementsResponseSchema.parse(response.data);
}
