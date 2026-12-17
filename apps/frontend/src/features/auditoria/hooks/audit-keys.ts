import type { GetAuditLogParams } from '../api/get-audit-log';

export const auditKeys = {
  all: ['audit'] as const,
  list: (params: GetAuditLogParams) => ['audit', 'list', params] as const,
  actors: (search: string) => ['audit', 'actors', search] as const,
};
