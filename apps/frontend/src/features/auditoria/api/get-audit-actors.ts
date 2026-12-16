import { auditActorsResponseSchema, type AuditActorsResponseDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface GetAuditActorsParams {
  readonly search?: string;
  readonly limit?: number;
}

export async function getAuditActors(
  params: GetAuditActorsParams = {},
): Promise<AuditActorsResponseDto> {
  const response = await apiClient.get('/auditoria/actores', {
    params: {
      ...(params.search ? { search: params.search } : {}),
      ...(params.limit ? { limit: params.limit } : {}),
    },
  });
  return auditActorsResponseSchema.parse(response.data);
}
