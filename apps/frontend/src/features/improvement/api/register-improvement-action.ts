import {
  registerImprovementActionResponseSchema,
  type RegisterImprovementActionRequestDto,
  type RegisterImprovementActionResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function registerImprovementAction(
  request: RegisterImprovementActionRequestDto,
): Promise<RegisterImprovementActionResponseDto> {
  const response = await apiClient.post<unknown>('/improvement-actions', request);
  return registerImprovementActionResponseSchema.parse(response.data);
}
