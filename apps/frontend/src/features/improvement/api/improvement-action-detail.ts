import {
  actionFollowUpSchema,
  advanceImprovementActionResponseSchema,
  improvementActionDetailSchema,
  type ActionFollowUpDto,
  type AdvanceImprovementActionResponseDto,
  type ImprovementActionDetailDto,
  type RegisterActionFollowUpRequestDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getImprovementAction(actionId: string): Promise<ImprovementActionDetailDto> {
  const response = await apiClient.get<unknown>(`/improvement-actions/${actionId}`);
  return improvementActionDetailSchema.parse(response.data);
}

/** Inicia la ejecución de la acción (HU-066, CA1): el servidor registra la fecha. */
export async function advanceImprovementAction(
  actionId: string,
): Promise<AdvanceImprovementActionResponseDto> {
  const response = await apiClient.post<unknown>(`/improvement-actions/${actionId}/advance`, {
    targetStatus: 'IN_PROGRESS',
  });
  return advanceImprovementActionResponseSchema.parse(response.data);
}

export async function registerActionFollowUp(
  actionId: string,
  request: RegisterActionFollowUpRequestDto,
): Promise<ActionFollowUpDto> {
  const response = await apiClient.post<unknown>(
    `/improvement-actions/${actionId}/follow-ups`,
    request,
  );
  return actionFollowUpSchema.parse(response.data);
}
