import { attributeHistoryResponseSchema, type AttributeHistoryResponseDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getAttributeHistory(
  attributeId: string,
): Promise<AttributeHistoryResponseDto> {
  const response = await apiClient.get<unknown>(
    `/results/graduate-attributes/${encodeURIComponent(attributeId)}/history`,
  );
  return attributeHistoryResponseSchema.parse(response.data);
}
