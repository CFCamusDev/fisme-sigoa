import {
  approvePlanAssessmentResponseSchema,
  type ApprovePlanAssessmentResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function approvePlanAssessment(
  planId: string,
): Promise<ApprovePlanAssessmentResponse> {
  const response = await apiClient.post<unknown>(
    `/plan-assessments/${encodeURIComponent(planId)}/approve`,
    {},
  );
  return approvePlanAssessmentResponseSchema.parse(response.data);
}
