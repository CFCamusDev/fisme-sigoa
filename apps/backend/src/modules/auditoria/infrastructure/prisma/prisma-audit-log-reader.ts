import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  AuditLogFilters,
  AuditLogPageRequest,
  AuditLogReader,
  AuditLogRow,
} from '../../domain/ports/audit-log-reader.js';

/** Lector de solo lectura de `audit_logs` (D2 del plan): `findMany` y `count`, sin escritura. */
export class PrismaAuditLogReader implements AuditLogReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async search(
    filters: AuditLogFilters,
    page: AuditLogPageRequest,
  ): Promise<{ items: readonly AuditLogRow[]; total: number }> {
    const db = this.dbProvider.get();
    const occurredAt = {
      ...(filters.occurredFrom ? { gte: filters.occurredFrom } : {}),
      ...(filters.occurredBefore ? { lt: filters.occurredBefore } : {}),
    };
    const where = {
      ...(filters.actor ? { actor: filters.actor } : {}),
      ...(filters.entity ? { entity: filters.entity } : {}),
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.sequence !== undefined ? { sequence: filters.sequence } : {}),
      ...(Object.keys(occurredAt).length > 0 ? { occurredAt } : {}),
    };

    const [rows, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        orderBy: { sequence: 'desc' },
        skip: page.skip,
        take: page.take,
      }),
      db.auditLog.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        sequence: row.sequence,
        occurredAt: row.occurredAt,
        actor: row.actor,
        ip: row.ip,
        requestId: row.requestId,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        before: row.before,
        after: row.after,
        previousHash: row.previousHash,
        hash: row.hash,
      })),
      total,
    };
  }
}
