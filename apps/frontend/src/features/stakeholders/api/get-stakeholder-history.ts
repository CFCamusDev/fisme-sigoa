import { stakeholderHistoryResponseSchema, type StakeholderHistoryResponse } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

/** Ficha del constituyente con su historial de participación por año (HU-024, RF-024). */
export async function getStakeholderHistory(
  stakeholderId: string,
): Promise<StakeholderHistoryResponse> {
  const response = await apiClient.get<unknown>(
    `/stakeholders/${encodeURIComponent(stakeholderId)}/history`,
  );
  return stakeholderHistoryResponseSchema.parse(response.data);
}
