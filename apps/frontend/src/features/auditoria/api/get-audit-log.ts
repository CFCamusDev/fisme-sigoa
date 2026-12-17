import { auditLogPageSchema, type AuditLogPageDto, type AuditLogQueryDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export type GetAuditLogParams = Partial<
  Pick<
    AuditLogQueryDto,
    'actor' | 'entity' | 'action' | 'from' | 'to' | 'sequence' | 'page' | 'pageSize'
  >
>;

/** Envía solo los filtros con valor: un texto vacío no es un filtro. */
function definedParams(params: GetAuditLogParams): Record<string, string | number> {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== ''),
  ) as Record<string, string | number>;
}

export async function getAuditLog(params: GetAuditLogParams = {}): Promise<AuditLogPageDto> {
  const response = await apiClient.get<unknown>('/auditoria', { params: definedParams(params) });
  return auditLogPageSchema.parse(response.data);
}
