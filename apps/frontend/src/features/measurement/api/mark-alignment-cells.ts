import {
  markAlignmentCellsResponseSchema,
  type MarkAlignmentCellsRequest,
  type MarkAlignmentCellsResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface MarkAlignmentCellsParams extends MarkAlignmentCellsRequest {
  readonly matrixId: string;
}

export async function markAlignmentCells(
  params: MarkAlignmentCellsParams,
): Promise<MarkAlignmentCellsResponse> {
  const response = await apiClient.put<unknown>(
    `/alignment-matrices/${encodeURIComponent(params.matrixId)}/marks`,
    { changes: params.changes },
  );
  return markAlignmentCellsResponseSchema.parse(response.data);
}
