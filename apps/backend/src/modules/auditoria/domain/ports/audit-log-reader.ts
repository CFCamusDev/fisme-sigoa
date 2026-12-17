export type AuditLogActionValue =
  | 'CREATE'
  | 'UPDATE'
  | 'STATE_CHANGE'
  | 'VOID'
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILURE'
  | 'ROLE_CHANGE'
  | 'PERMISSION_CHANGE'
  | 'PARAMETER_CHANGE'
  | 'DOWNLOAD'
  | 'PUBLIC_RESPONSE'
  | 'ACCESS_DENIED';

export interface AuditLogFilters {
  readonly actor?: string;
  readonly entity?: string;
  readonly action?: AuditLogActionValue;
  readonly occurredFrom?: Date;
  readonly occurredBefore?: Date;
  readonly sequence?: bigint;
}

export interface AuditLogRow {
  readonly id: string;
  readonly sequence: bigint;
  readonly occurredAt: Date;
  readonly actor: string;
  readonly ip: string | null;
  readonly requestId: string | null;
  readonly action: AuditLogActionValue;
  readonly entity: string;
  readonly entityId: string;
  readonly before: unknown;
  readonly after: unknown;
  readonly previousHash: string | null;
  readonly hash: string;
}

export interface AuditLogPageRequest {
  readonly skip: number;
  readonly take: number;
}

/** Lectura filtrada y paginada de `audit_logs`, de la más reciente a la más antigua. Solo lee. */
export interface AuditLogReader {
  search(
    filters: AuditLogFilters,
    page: AuditLogPageRequest,
  ): Promise<{ items: readonly AuditLogRow[]; total: number }>;
}
