import {
  openPlanAssessmentResponseSchema,
  type OpenPlanAssessmentRequest,
  type OpenPlanAssessmentResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function openPlanAssessment(
  body: OpenPlanAssessmentRequest,
): Promise<OpenPlanAssessmentResponse> {
  const response = await apiClient.post<unknown>('/plan-assessments', body);
  return openPlanAssessmentResponseSchema.parse(response.data);
}
