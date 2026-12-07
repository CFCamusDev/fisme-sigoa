import {
  openAlignmentMatrixResponseSchema,
  type OpenAlignmentMatrixInput,
  type OpenAlignmentMatrixResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function openAlignmentMatrix(
  input: OpenAlignmentMatrixInput,
): Promise<OpenAlignmentMatrixResponse> {
  const response = await apiClient.post<unknown>('/alignment-matrices', input);
  return openAlignmentMatrixResponseSchema.parse(response.data);
}
