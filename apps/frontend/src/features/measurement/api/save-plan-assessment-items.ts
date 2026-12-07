import {
  savePlanAssessmentItemsResponseSchema,
  type SavePlanAssessmentItemsRequest,
  type SavePlanAssessmentItemsResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface SavePlanAssessmentItemsParams {
  readonly planId: string;
  readonly body: SavePlanAssessmentItemsRequest;
}

export async function savePlanAssessmentItems({
  planId,
  body,
}: SavePlanAssessmentItemsParams): Promise<SavePlanAssessmentItemsResponse> {
  const response = await apiClient.put<unknown>(
    `/plan-assessments/${encodeURIComponent(planId)}/items`,
    body,
  );
  return savePlanAssessmentItemsResponseSchema.parse(response.data);
}
