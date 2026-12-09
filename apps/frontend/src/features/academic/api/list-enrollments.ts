import {
  ENROLLMENT_LIST_PAGE_SIZE_DEFAULT,
  enrollmentListResponseSchema,
  type EnrollmentListResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListEnrollmentsParams {
  readonly courseOfferingId: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listEnrollments(
  params: ListEnrollmentsParams,
): Promise<EnrollmentListResponseDto> {
  const response = await apiClient.get<unknown>(
    `/course-offerings/${encodeURIComponent(params.courseOfferingId)}/enrollments`,
    {
      params: {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? ENROLLMENT_LIST_PAGE_SIZE_DEFAULT,
      },
    },
  );
  return enrollmentListResponseSchema.parse(response.data);
}
