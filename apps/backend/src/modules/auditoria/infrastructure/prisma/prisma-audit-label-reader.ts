import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { AuditEntityRef, AuditLabelReader } from '../../domain/ports/audit-label-reader.js';

function formatUserName(user: {
  readonly names: string;
  readonly firstSurname: string;
  readonly secondSurname: string | null;
}): string {
  return [user.names, user.firstSurname, user.secondSurname].filter(Boolean).join(' ');
}

export class PrismaAuditLabelReader implements AuditLabelReader {
  constructor(private readonly dbProvider: DbProvider) {}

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
        map.set(user.id, formatUserName(user));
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

    const addEntries = (entity: string, entries: readonly [string, string][]) => {
      for (const [id, label] of entries) {
        map.set(`${entity}:${id}`, label);
      }
    };

    const userIds = idsByEntity.get('User');
    if (userIds) {
      tasks.push(
        db.user
          .findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, names: true, firstSurname: true, secondSurname: true },
          })
          .then((rows) =>
            addEntries(
              'User',
              rows.map((r) => [r.id, formatUserName(r)]),
            ),
          ),
      );
    }

    const actionIds = idsByEntity.get('ImprovementAction');
    if (actionIds) {
      tasks.push(
        db.improvementAction
          .findMany({
            where: { id: { in: [...actionIds] } },
            select: { id: true, code: true },
          })
          .then((rows) =>
            addEntries(
              'ImprovementAction',
              rows.map((r) => [r.id, r.code]),
            ),
          ),
      );
    }

    const planIds = idsByEntity.get('ImprovementPlan');
    if (planIds) {
      tasks.push(
        db.improvementPlan
          .findMany({
            where: { id: { in: [...planIds] } },
            select: { id: true, year: true },
          })
          .then((rows) =>
            addEntries(
              'ImprovementPlan',
              rows.map((r) => [r.id, String(r.year)]),
            ),
          ),
      );
    }

    const resolutionIds = idsByEntity.get('Resolution');
    if (resolutionIds) {
      tasks.push(
        db.resolution
          .findMany({
            where: { id: { in: [...resolutionIds] } },
            select: { id: true, number: true },
          })
          .then((rows) =>
            addEntries(
              'Resolution',
              rows.map((r) => [r.id, r.number]),
            ),
          ),
      );
    }

    const minutesIds = idsByEntity.get('Minutes');
    if (minutesIds) {
      tasks.push(
        db.minutes
          .findMany({
            where: { id: { in: [...minutesIds] } },
            select: { id: true, number: true },
          })
          .then((rows) =>
            addEntries(
              'Minutes',
              rows.map((r) => [r.id, r.number]),
            ),
          ),
      );
    }

    const semesterIds = idsByEntity.get('Semester');
    if (semesterIds) {
      tasks.push(
        db.semester
          .findMany({
            where: { id: { in: [...semesterIds] } },
            select: { id: true, code: true },
          })
          .then((rows) =>
            addEntries(
              'Semester',
              rows.map((r) => [r.id, r.code]),
            ),
          ),
      );
    }

    const programIds = idsByEntity.get('Program');
    if (programIds) {
      tasks.push(
        db.program
          .findMany({
            where: { id: { in: [...programIds] } },
            select: { id: true, code: true },
          })
          .then((rows) =>
            addEntries(
              'Program',
              rows.map((r) => [r.id, r.code]),
            ),
          ),
      );
    }

    const courseIds = idsByEntity.get('Course');
    if (courseIds) {
      tasks.push(
        db.course
          .findMany({
            where: { id: { in: [...courseIds] } },
            select: { id: true, code: true, name: true },
          })
          .then((rows) =>
            addEntries(
              'Course',
              rows.map((r) => [r.id, `${r.code} · ${r.name}`]),
            ),
          ),
      );
    }

    const stakeholderIds = idsByEntity.get('Stakeholder');
    if (stakeholderIds) {
      tasks.push(
        db.stakeholder
          .findMany({
            where: { id: { in: [...stakeholderIds] } },
            select: { id: true, fullName: true },
          })
          .then((rows) =>
            addEntries(
              'Stakeholder',
              rows.map((r) => [r.id, r.fullName]),
            ),
          ),
      );
    }

    const executionIds = idsByEntity.get('ProcessExecution');
    if (executionIds) {
      tasks.push(
        db.processExecution
          .findMany({
            where: { id: { in: [...executionIds] } },
            select: { id: true, name: true },
          })
          .then((rows) =>
            addEntries(
              'ProcessExecution',
              rows.map((r) => [r.id, r.name]),
            ),
          ),
      );
    }

    const versionIds = idsByEntity.get('CatalogVersion');
    if (versionIds) {
      tasks.push(
        db.catalogVersion
          .findMany({
            where: { id: { in: [...versionIds] } },
            select: { id: true, number: true },
          })
          .then((rows) =>
            addEntries(
              'CatalogVersion',
              rows.map((r) => [r.id, `v${r.number}`]),
            ),
          ),
      );
    }

    await Promise.all(tasks);
    return map;
  }
}
