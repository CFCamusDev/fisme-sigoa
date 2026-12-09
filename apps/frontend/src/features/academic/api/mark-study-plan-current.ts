import { studyPlanSchema, type StudyPlanDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function markStudyPlanCurrent(studyPlanId: string): Promise<StudyPlanDto> {
  const response = await apiClient.post<unknown>(`/study-plans/${studyPlanId}/current`, {});
  return studyPlanSchema.parse(response.data);
}
