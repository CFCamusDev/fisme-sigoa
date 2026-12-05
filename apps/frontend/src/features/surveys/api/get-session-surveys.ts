import { listSessionSurveysResponseSchema, type ListSessionSurveysResponse } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getSessionSurveys(sessionId: string): Promise<ListSessionSurveysResponse> {
  const response = await apiClient.get<unknown>(
    `/sessions/${encodeURIComponent(sessionId)}/surveys`,
  );
  return listSessionSurveysResponseSchema.parse(response.data);
}
