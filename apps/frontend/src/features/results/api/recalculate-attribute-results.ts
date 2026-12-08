import {
  attributeResultsResponseSchema,
  type AttributeResultsResponseDto,
  type RecalculateAttributeResultsRequestDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function recalculateAttributeResults(
  request: RecalculateAttributeResultsRequestDto,
): Promise<AttributeResultsResponseDto> {
  const response = await apiClient.post<unknown>(
    '/results/graduate-attributes/recalculate',
    request,
  );
  return attributeResultsResponseSchema.parse(response.data);
}
