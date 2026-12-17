import {
  listImprovementActionsResponseSchema,
  type ListImprovementActionsQueryDto,
  type ListImprovementActionsResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export type ListImprovementActionsParams = Partial<
  Pick<
    ListImprovementActionsQueryDto,
    'page' | 'pageSize' | 'status' | 'attributeResultId' | 'withoutPlan'
  >
>;

export async function listImprovementActions(
  params: ListImprovementActionsParams = {},
): Promise<ListImprovementActionsResponseDto> {
  const response = await apiClient.get<unknown>('/improvement-actions', { params });
  return listImprovementActionsResponseSchema.parse(response.data);
}
