import type { AuditEntityType } from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  AuditActorOption,
  AuditEntityRef,
  AuditLabelReader,
  SearchAuditActorsQuery,
} from '../../domain/ports/audit-label-reader.js';
import {
  AUDIT_ENTITY_LABEL_RESOLVERS,
  formatAuditUserName,
} from './audit-entity-label-resolvers.js';

export interface AuditLabelReaderLogger {
  warn(obj: Record<string, unknown>, message: string): void;
}

export class PrismaAuditLabelReader implements AuditLabelReader {
  constructor(
    private readonly dbProvider: DbProvider,
    private readonly logger?: AuditLabelReaderLogger,
  ) {}

  async resolveActorNames(actors: readonly string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const uniqueActors = [...new Set(actors.map((a) => a.trim()).filter(Boolean))];
    if (uniqueActors.length === 0) {
      return map;
    }

    const userIds: string[] = [];
    for (const actor of uniqueActors) {
      if (actor === 'system') {
        map.set('system', 'Sistema');
      } else {
        userIds.push(actor);
      }
    }

    if (userIds.length > 0) {
      const users = await this.dbProvider.get().user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, names: true, firstSurname: true, secondSurname: true },
      });
      for (const user of users) {
        map.set(user.id, formatAuditUserName(user));
      }
    }

    return map;
  }

  async resolveEntityLabels(refs: readonly AuditEntityRef[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (refs.length === 0) {
      return map;
    }

    const idsByEntity = new Map<string, Set<string>>();
    for (const ref of refs) {
      let set = idsByEntity.get(ref.entity);
      if (!set) {
        set = new Set<string>();
        idsByEntity.set(ref.entity, set);
      }
      set.add(ref.entityId);
    }

    const db = this.dbProvider.get();
    const tasks: Promise<void>[] = [];

    for (const [entity, ids] of idsByEntity) {
      const resolver = AUDIT_ENTITY_LABEL_RESOLVERS[entity as AuditEntityType] as
        (typeof AUDIT_ENTITY_LABEL_RESOLVERS)[AuditEntityType] | undefined;

      if (!resolver) {
        this.logger?.warn({ entity }, 'Missing audit entity label resolver');
        continue;
      }

      tasks.push(
        resolver(db, [...ids]).then((entries) => {
          for (const [id, label] of entries) {
            map.set(`${entity}:${id}`, label);
          }
        }),
      );
    }

    await Promise.all(tasks);
    return map;
  }

  async searchActors(query: SearchAuditActorsQuery): Promise<readonly AuditActorOption[]> {
    const normalizedSearch = query.search?.trim() ?? '';
    const items: AuditActorOption[] = [];

    if (!normalizedSearch || 'sistema'.includes(normalizedSearch.toLowerCase())) {
      items.push({ id: 'system', name: 'Sistema' });
    }

    const remaining = query.limit - items.length;
    if (remaining <= 0) {
      return items.slice(0, query.limit);
    }

    const tokens = normalizedSearch ? normalizedSearch.split(/\s+/).filter(Boolean) : [];
    const users = await this.dbProvider.get().user.findMany({
      where:
        tokens.length > 0
          ? {
              AND: tokens.map((token) => ({
                OR: [
                  { names: { contains: token, mode: 'insensitive' } },
                  { firstSurname: { contains: token, mode: 'insensitive' } },
                  { secondSurname: { contains: token, mode: 'insensitive' } },
                ],
              })),
            }
          : {},
      select: { id: true, names: true, firstSurname: true, secondSurname: true },
      orderBy: [{ firstSurname: 'asc' }, { names: 'asc' }],
      take: remaining,
    });

    for (const user of users) {
      items.push({ id: user.id, name: formatAuditUserName(user) });
    }

    return items;
  }
}
