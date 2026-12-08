import { annex11ResponseSchema, type Annex11ResponseDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getAnnex11(measurementId: string): Promise<Annex11ResponseDto> {
  const response = await apiClient.get<unknown>(
    `/measurements/${encodeURIComponent(measurementId)}/annex-11`,
  );
  return annex11ResponseSchema.parse(response.data);
}
