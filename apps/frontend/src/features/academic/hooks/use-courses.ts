import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { CourseListResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listCourses, type ListCoursesParams } from '../api/list-courses';
import { courseKeys } from './course-keys';

export function useCourses(
  params: ListCoursesParams,
): UseQueryResult<CourseListResponse, ApiError> {
  return useQuery<CourseListResponse, ApiError>({
    queryKey: courseKeys.list(params),
    queryFn: () => listCourses(params),
    enabled: params.studyPlanId.length > 0,
  });
}
