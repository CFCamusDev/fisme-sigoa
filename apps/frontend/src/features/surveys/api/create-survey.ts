import { surveyDtoSchema, type CreateSurveyRequest, type SurveyDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function createSurvey(params: {
  readonly sessionId: string;
  readonly data: CreateSurveyRequest;
}): Promise<SurveyDto> {
  const response = await apiClient.post<unknown>(
    `/sessions/${encodeURIComponent(params.sessionId)}/surveys`,
    params.data,
  );
  return surveyDtoSchema.parse(response.data);
}
