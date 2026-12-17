import {
  improvementPlanDetailSchema,
  improvementPlanSchema,
  listImprovementPlansResponseSchema,
  listResolutionsResponseSchema,
  type CreateImprovementPlanRequestDto,
  type ImprovementPlanDetailDto,
  type ImprovementPlanDto,
  type ListImprovementPlansQueryDto,
  type ListImprovementPlansResponseDto,
  type ListResolutionsResponse,
  type SubmitImprovementPlanRequestDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export type ListImprovementPlansParams = Partial<
  Pick<ListImprovementPlansQueryDto, 'page' | 'pageSize' | 'year' | 'status'>
>;

export async function listImprovementPlans(
  params: ListImprovementPlansParams = {},
): Promise<ListImprovementPlansResponseDto> {
  const response = await apiClient.get<unknown>('/improvement-plans', { params });
  return listImprovementPlansResponseSchema.parse(response.data);
}

export async function getImprovementPlan(planId: string): Promise<ImprovementPlanDetailDto> {
  const response = await apiClient.get<unknown>(`/improvement-plans/${planId}`);
  return improvementPlanDetailSchema.parse(response.data);
}

export async function createImprovementPlan(
  request: CreateImprovementPlanRequestDto,
): Promise<ImprovementPlanDto> {
  const response = await apiClient.post<unknown>('/improvement-plans', request);
  return improvementPlanSchema.parse(response.data);
}

export async function submitImprovementPlanForApproval(
  planId: string,
  request: SubmitImprovementPlanRequestDto,
): Promise<ImprovementPlanDto> {
  const response = await apiClient.post<unknown>(`/improvement-plans/${planId}/approval`, request);
  return improvementPlanSchema.parse(response.data);
}

export async function closeImprovementPlan(planId: string): Promise<ImprovementPlanDto> {
  const response = await apiClient.post<unknown>(`/improvement-plans/${planId}/close`, {});
  return improvementPlanSchema.parse(response.data);
}

export async function listRegisteredPlanResolutions(): Promise<ListResolutionsResponse> {
  const response = await apiClient.get<unknown>('/resolutions', {
    params: { type: 'IMPROVEMENT_PLAN', status: 'REGISTERED', pageSize: 100 },
  });
  return listResolutionsResponseSchema.parse(response.data);
}
