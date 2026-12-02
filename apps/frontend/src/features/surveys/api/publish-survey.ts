import { surveyDtoSchema, type PublishSurveyRequest, type SurveyDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function publishSurvey(surveyId: string): Promise<SurveyDto> {
  const payload: PublishSurveyRequest = {};
  const response = await apiClient.post<unknown>(
    `/surveys/${encodeURIComponent(surveyId)}/publish`,
    payload,
  );
  return surveyDtoSchema.parse(response.data);
}
