import {
  updateAlignmentMarkScaleResponseSchema,
  type UpdateAlignmentMarkScaleRequest,
  type UpdateAlignmentMarkScaleResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface UpdateAlignmentMarkScaleParams extends UpdateAlignmentMarkScaleRequest {
  readonly matrixId: string;
}

export async function updateAlignmentMarkScale(
  params: UpdateAlignmentMarkScaleParams,
): Promise<UpdateAlignmentMarkScaleResponse> {
  const response = await apiClient.patch<unknown>(
    `/alignment-matrices/${encodeURIComponent(params.matrixId)}/mark-scale`,
    { markScale: params.markScale },
  );
  return updateAlignmentMarkScaleResponseSchema.parse(response.data);
}
