import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { CourseOfferingListResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listCourseOfferings, type ListCourseOfferingsParams } from '../api/list-course-offerings';
import { courseOfferingKeys } from './course-offering-keys';

export function useCourseOfferings(
  params: ListCourseOfferingsParams,
): UseQueryResult<CourseOfferingListResponse, ApiError> {
  return useQuery<CourseOfferingListResponse, ApiError>({
    queryKey: courseOfferingKeys.list(params),
    queryFn: () => listCourseOfferings(params),
    enabled: params.semesterId.length > 0,
  });
}
