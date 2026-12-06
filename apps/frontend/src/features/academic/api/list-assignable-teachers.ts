import {
  COURSE_OFFERING_PAGE_SIZE_DEFAULT,
  assignableTeacherListResponseSchema,
  type AssignableTeacherListResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListAssignableTeachersParams {
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listAssignableTeachers(
  params: ListAssignableTeachersParams = {},
): Promise<AssignableTeacherListResponse> {
  const response = await apiClient.get<unknown>('/course-offerings/teachers', {
    params: {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? COURSE_OFFERING_PAGE_SIZE_DEFAULT,
    },
  });
  return assignableTeacherListResponseSchema.parse(response.data);
}
