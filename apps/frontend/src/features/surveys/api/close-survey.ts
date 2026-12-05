import { surveyDtoSchema, type CloseSurveyRequest, type SurveyDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function closeSurvey(params: {
  readonly surveyId: string;
  readonly data?: CloseSurveyRequest;
}): Promise<SurveyDto> {
  const response = await apiClient.post<unknown>(
    `/surveys/${encodeURIComponent(params.surveyId)}/close`,
    params.data ?? {},
  );
  return surveyDtoSchema.parse(response.data);
}
