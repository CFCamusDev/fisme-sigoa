import { surveyParticipationResponseSchema, type SurveyParticipationResponse } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getSurveyParticipation(
  surveyId: string,
): Promise<SurveyParticipationResponse> {
  const response = await apiClient.get<unknown>(
    `/surveys/${encodeURIComponent(surveyId)}/participation`,
  );
  return surveyParticipationResponseSchema.parse(response.data);
}
