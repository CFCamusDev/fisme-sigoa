import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { EnrollmentListResponseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listEnrollments, type ListEnrollmentsParams } from '../api/list-enrollments';
import { enrollmentKeys } from './enrollment-keys';

export function useEnrollments(
  params: ListEnrollmentsParams,
): UseQueryResult<EnrollmentListResponseDto, ApiError> {
  return useQuery<EnrollmentListResponseDto, ApiError>({
    queryKey: enrollmentKeys.list(params),
    queryFn: () => listEnrollments(params),
    enabled: params.courseOfferingId.length > 0,
  });
}
