import { studyPlanListResponseSchema, type StudyPlanListResponse } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ListStudyPlansParams {
  readonly page?: number;
  readonly pageSize?: number;
}

export async function listStudyPlans(
  params: ListStudyPlansParams = {},
): Promise<StudyPlanListResponse> {
  const response = await apiClient.get<unknown>('/study-plans', {
    params: {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 10,
    },
  });
  return studyPlanListResponseSchema.parse(response.data);
}
