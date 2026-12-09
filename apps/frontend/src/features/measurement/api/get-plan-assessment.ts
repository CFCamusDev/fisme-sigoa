import { getPlanAssessmentResponseSchema, type PlanAssessmentViewDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getPlanAssessment(executionId: string): Promise<PlanAssessmentViewDto> {
  const response = await apiClient.get<unknown>('/plan-assessments', {
    params: { executionId },
  });
  return getPlanAssessmentResponseSchema.parse(response.data).view;
}
