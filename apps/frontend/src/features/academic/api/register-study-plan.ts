import { studyPlanSchema, type RegisterStudyPlanRequest, type StudyPlanDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function registerStudyPlan(input: RegisterStudyPlanRequest): Promise<StudyPlanDto> {
  const response = await apiClient.post<unknown>('/study-plans', input);
  return studyPlanSchema.parse(response.data);
}
