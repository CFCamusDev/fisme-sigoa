import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AuditLogPageDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getAuditLog, type GetAuditLogParams } from '../api/get-audit-log';
import { auditKeys } from './audit-keys';

/**
 * Consulta de la auditoría (HU-071). Solo lectura: TanStack Query comparte la petición en vuelo
 * por clave y conserva la página anterior mientras llega la siguiente.
 */
export function useAuditLog(
  params: GetAuditLogParams = {},
): UseQueryResult<AuditLogPageDto, ApiError> {
  return useQuery<AuditLogPageDto, ApiError>({
    queryKey: auditKeys.list(params),
    queryFn: () => getAuditLog(params),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });
}
