import {
  COURSE_OFFERING_PAGE_SIZE_DEFAULT,
  myCoursesResponseSchema,
  type MyCoursesResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListMyCoursesParams {
  readonly semesterId?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listMyCourses(params: ListMyCoursesParams = {}): Promise<MyCoursesResponse> {
  const response = await apiClient.get<unknown>('/my-courses', {
    params: {
      ...(params.semesterId ? { semesterId: params.semesterId } : {}),
      page: params.page ?? 1,
      pageSize: params.pageSize ?? COURSE_OFFERING_PAGE_SIZE_DEFAULT,
    },
  });
  return myCoursesResponseSchema.parse(response.data);
}
