import { attributeResultsResponseSchema, type AttributeResultsResponseDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getAttributeResults(semester: string): Promise<AttributeResultsResponseDto> {
  const response = await apiClient.get<unknown>('/results/graduate-attributes', {
    params: { semester },
  });
  return attributeResultsResponseSchema.parse(response.data);
}
