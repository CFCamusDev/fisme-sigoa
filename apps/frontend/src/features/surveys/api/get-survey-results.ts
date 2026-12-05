import { surveyResultsResponseSchema, type SurveyResultsResponse } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getSurveyResults(surveyId: string): Promise<SurveyResultsResponse> {
  const response = await apiClient.get<unknown>(`/surveys/${encodeURIComponent(surveyId)}/results`);
  return surveyResultsResponseSchema.parse(response.data);
}
