import {
  COURSE_OFFERING_PAGE_SIZE_DEFAULT,
  courseOfferingListResponseSchema,
  type CourseOfferingListResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListCourseOfferingsParams {
  readonly semesterId: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listCourseOfferings(
  params: ListCourseOfferingsParams,
): Promise<CourseOfferingListResponse> {
  const response = await apiClient.get<unknown>('/course-offerings', {
    params: {
      semesterId: params.semesterId,
      page: params.page ?? 1,
      pageSize: params.pageSize ?? COURSE_OFFERING_PAGE_SIZE_DEFAULT,
    },
  });
  return courseOfferingListResponseSchema.parse(response.data);
}
