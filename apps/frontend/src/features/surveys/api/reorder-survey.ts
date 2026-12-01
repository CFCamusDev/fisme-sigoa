import { surveyDtoSchema, type ReorderSurveyRequest, type SurveyDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function reorderSurvey(params: {
  readonly surveyId: string;
  readonly data: ReorderSurveyRequest;
}): Promise<SurveyDto> {
  const response = await apiClient.put<unknown>(
    `/surveys/${encodeURIComponent(params.surveyId)}/order`,
    params.data,
  );
  return surveyDtoSchema.parse(response.data);
}
