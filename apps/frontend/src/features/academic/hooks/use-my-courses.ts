import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { MyCoursesResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { listMyCourses, type ListMyCoursesParams } from '../api/list-my-courses';
import { courseOfferingKeys } from './course-offering-keys';

export function useMyCourses(
  params: ListMyCoursesParams = {},
): UseQueryResult<MyCoursesResponse, ApiError> {
  return useQuery<MyCoursesResponse, ApiError>({
    queryKey: courseOfferingKeys.myCoursesList(params),
    queryFn: () => listMyCourses(params),
  });
}
