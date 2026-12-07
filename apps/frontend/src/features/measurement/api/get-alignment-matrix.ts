import { alignmentMatrixViewSchema, type AlignmentMatrixViewDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getAlignmentMatrix(studyPlanId: string): Promise<AlignmentMatrixViewDto> {
  const response = await apiClient.get<unknown>(
    `/alignment-matrices/${encodeURIComponent(studyPlanId)}`,
  );
  return alignmentMatrixViewSchema.parse(response.data);
}
