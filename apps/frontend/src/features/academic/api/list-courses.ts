import {
  COURSE_LIST_PAGE_SIZE_DEFAULT,
  courseListResponseSchema,
  type CourseListResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListCoursesParams {
  readonly studyPlanId: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listCourses(params: ListCoursesParams): Promise<CourseListResponse> {
  const response = await apiClient.get<unknown>(
    `/study-plans/${encodeURIComponent(params.studyPlanId)}/courses`,
    {
      params: {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? COURSE_LIST_PAGE_SIZE_DEFAULT,
      },
    },
  );
  return courseListResponseSchema.parse(response.data);
}
