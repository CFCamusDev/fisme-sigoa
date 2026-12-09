import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AssignableTeacherListResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  listAssignableTeachers,
  type ListAssignableTeachersParams,
} from '../api/list-assignable-teachers';
import { courseOfferingKeys } from './course-offering-keys';

export function useAssignableTeachers(
  params: ListAssignableTeachersParams = {},
  options?: { enabled?: boolean },
): UseQueryResult<AssignableTeacherListResponse, ApiError> {
  return useQuery<AssignableTeacherListResponse, ApiError>({
    queryKey: courseOfferingKeys.teachersList(params),
    queryFn: () => listAssignableTeachers(params),
    enabled: options?.enabled ?? true,
  });
}
