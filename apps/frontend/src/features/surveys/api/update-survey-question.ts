import {
  surveyQuestionDtoSchema,
  type SurveyQuestionDto,
  type UpdateSurveyQuestionRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function updateSurveyQuestion(params: {
  readonly questionId: string;
  readonly data: UpdateSurveyQuestionRequest;
}): Promise<SurveyQuestionDto> {
  const response = await apiClient.patch<unknown>(
    `/survey-questions/${encodeURIComponent(params.questionId)}`,
    params.data,
  );
  return surveyQuestionDtoSchema.parse(response.data);
}
