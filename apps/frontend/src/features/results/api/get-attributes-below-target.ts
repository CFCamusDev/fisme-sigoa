import {
  attributesBelowTargetResponseSchema,
  type AttributesBelowTargetResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getAttributesBelowTarget(
  semester: string,
): Promise<AttributesBelowTargetResponseDto> {
  const response = await apiClient.get<unknown>('/results/graduate-attributes/below-target', {
    params: { semester },
  });
  return attributesBelowTargetResponseSchema.parse(response.data);
}
