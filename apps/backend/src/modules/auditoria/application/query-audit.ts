import { auditLogPageSchema, type AuditLogPageDto } from '@sigoa/shared';
import type { AuditAccessChecker } from '../domain/ports/audit-access-checker.js';
import type { AuditLabelReader } from '../domain/ports/audit-label-reader.js';
import type {
  AuditLogActionValue,
  AuditLogFilters,
  AuditLogReader,
} from '../domain/ports/audit-log-reader.js';
import { buildOccurredRange } from '../domain/policies/audit-filters.js';

export interface QueryAuditCommand {
  readonly actorId: string;
  readonly actor?: string | undefined;
  readonly entity?: string | undefined;
  readonly action?: AuditLogActionValue | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly sequence?: string | undefined;
  readonly page: number;
  readonly pageSize: number;
  readonly meta?: { method?: string; route?: string };
}

export type QueryAuditResult = AuditLogPageDto;

export interface QueryAuditDependencies {
  readonly accessChecker: AuditAccessChecker;
  readonly reader: AuditLogReader;
  readonly labelReader: AuditLabelReader;
}

/**
 * Consulta de la auditoría (RF-071, RS-044). Solo lectura: verifica `auditoria.ver` (Global),
 * normaliza los filtros y lee una página; no escribe ni audita (D3 del plan).
 */
export class QueryAuditUseCase {
  constructor(private readonly deps: QueryAuditDependencies) {}

  async execute(command: QueryAuditCommand): Promise<QueryAuditResult> {
    await this.deps.accessChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'auditoria.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const range = buildOccurredRange({ from: command.from, to: command.to });
    const filters: AuditLogFilters = {
      ...(command.actor ? { actor: command.actor } : {}),
      ...(command.entity ? { entity: command.entity } : {}),
      ...(command.action ? { action: command.action } : {}),
      ...(command.sequence ? { sequence: BigInt(command.sequence) } : {}),
      ...range,
    };

    const { items, total } = await this.deps.reader.search(filters, {
      skip: (command.page - 1) * command.pageSize,
      take: command.pageSize,
    });

    const [actorNames, entityLabels] =
      items.length > 0
        ? await Promise.all([
            this.deps.labelReader.resolveActorNames(items.map((row) => row.actor)),
            this.deps.labelReader.resolveEntityLabels(
              items.map((row) => ({ entity: row.entity, entityId: row.entityId })),
            ),
          ])
        : [new Map<string, string>(), new Map<string, string>()];

    return auditLogPageSchema.parse({
      items: items.map((row) => ({
        id: row.id,
        sequence: row.sequence.toString(),
        occurredAt: row.occurredAt.toISOString(),
        actor: row.actor,
        actorName: actorNames.get(row.actor) ?? null,
        ip: row.ip,
        requestId: row.requestId,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        entityLabel: entityLabels.get(`${row.entity}:${row.entityId}`) ?? null,
        before: row.before ?? null,
        after: row.after ?? null,
        previousHash: row.previousHash,
        hash: row.hash,
      })),
      page: command.page,
      pageSize: command.pageSize,
      total,
    });
  }
}
