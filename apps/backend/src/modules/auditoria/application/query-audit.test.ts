import { AUDIT_ACTION_VALUES } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { AUDIT_ACTIONS } from '../../../shared/audit/audit-action.js';
import { ForbiddenError, ValidationError } from '../../../shared/errors/app-error.js';
import type { AuditAccessChecker } from '../domain/ports/audit-access-checker.js';
import type { AuditLabelReader } from '../domain/ports/audit-label-reader.js';
import type { AuditLogReader, AuditLogRow } from '../domain/ports/audit-log-reader.js';
import { QueryAuditUseCase } from './query-audit.js';

const ROW: AuditLogRow = {
  id: 'log-1',
  // Mayor que 2^53: debe viajar como cadena sin perder dígitos.
  sequence: 9007199254740993n,
  occurredAt: new Date('2026-12-10T15:00:00.000Z'),
  actor: 'user-1',
  ip: null,
  requestId: null,
  action: 'UPDATE',
  entity: 'Parameter',
  entityId: 'p-1',
  before: { value: 1 },
  after: { value: 2 },
  previousHash: null,
  hash: 'a'.repeat(64),
};

function build() {
  const accessChecker = mock<AuditAccessChecker>();
  const reader = mock<AuditLogReader>();
  const labelReader = mock<AuditLabelReader>();
  accessChecker.assertAllowed.mockResolvedValue(undefined);
  reader.search.mockResolvedValue({ items: [ROW], total: 1 });
  labelReader.resolveActorNames.mockResolvedValue(new Map());
  labelReader.resolveEntityLabels.mockResolvedValue(new Map());
  return {
    accessChecker,
    reader,
    labelReader,
    useCase: new QueryAuditUseCase({ accessChecker, reader, labelReader }),
  };
}

describe('QueryAuditUseCase (HU-071, RF-071)', () => {
  it('returns records filtered by actor entity action and date with before and after', async () => {
    const { reader, useCase } = build();

    const result = await useCase.execute({
      actorId: 'admin-1',
      actor: 'user-1',
      entity: 'Parameter',
      action: 'UPDATE',
      from: '2026-12-10',
      to: '2026-12-10',
      page: 2,
      pageSize: 10,
    });

    expect(reader.search).toHaveBeenCalledWith(
      {
        actor: 'user-1',
        entity: 'Parameter',
        action: 'UPDATE',
        // Día completo de Lima (UTC-5): de 05:00 UTC del día 10 a 05:00 UTC del día 11.
        occurredFrom: new Date('2026-12-10T05:00:00.000Z'),
        occurredBefore: new Date('2026-12-11T05:00:00.000Z'),
      },
      { skip: 10, take: 10 },
    );
    expect(result).toEqual({
      items: [
        {
          id: 'log-1',
          sequence: '9007199254740993',
          occurredAt: '2026-12-10T15:00:00.000Z',
          actor: 'user-1',
          actorName: null,
          ip: null,
          requestId: null,
          action: 'UPDATE',
          entity: 'Parameter',
          entityId: 'p-1',
          entityLabel: null,
          before: { value: 1 },
          after: { value: 2 },
          previousHash: null,
          hash: 'a'.repeat(64),
        },
      ],
      page: 2,
      pageSize: 10,
      total: 1,
    });
  });

  it('filters by an exact sequence', async () => {
    const { reader, useCase } = build();

    await useCase.execute({ actorId: 'admin-1', sequence: '12', page: 1, pageSize: 20 });

    expect(reader.search).toHaveBeenCalledWith({ sequence: 12n }, { skip: 0, take: 20 });
  });

  it('places a late night record on the Lima day it belongs to', async () => {
    const { reader, useCase } = build();

    // 23:30 de Lima del 9 es 04:30 UTC del 10: pertenece al día 9 de Lima.
    await useCase.execute({ actorId: 'admin-1', to: '2026-12-09', page: 1, pageSize: 20 });

    const [filters] = reader.search.mock.calls[0]!;
    expect(new Date('2026-12-10T04:30:00.000Z') < filters.occurredBefore!).toBe(true);
    expect(new Date('2026-12-10T05:30:00.000Z') < filters.occurredBefore!).toBe(false);
  });

  it('denies access without auditoria.ver', async () => {
    const { accessChecker, reader, useCase } = build();
    accessChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ actorId: 'u-2', page: 1, pageSize: 20 })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(accessChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'auditoria.ver', scope: 'GLOBAL' }),
    );
    expect(reader.search).not.toHaveBeenCalled();
  });

  it('rejects an inverted date range with a typed error', async () => {
    const { reader, useCase } = build();

    const error = await useCase
      .execute({ actorId: 'admin-1', from: '2026-12-11', to: '2026-12-10', page: 1, pageSize: 20 })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ValidationError);
    expect(reader.search).not.toHaveBeenCalled();
  });

  it('returns an empty page when there are no records', async () => {
    const { reader, useCase } = build();
    reader.search.mockResolvedValue({ items: [], total: 0 });

    const result = await useCase.execute({ actorId: 'admin-1', page: 1, pageSize: 20 });

    expect(result).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  });

  it('serializes missing before and after as null and never returns the Prisma entity', async () => {
    const { reader, useCase } = build();
    reader.search.mockResolvedValue({
      items: [{ ...ROW, before: undefined, after: null }],
      total: 1,
    });

    const result = await useCase.execute({ actorId: 'admin-1', page: 1, pageSize: 20 });

    expect(result.items[0]).toMatchObject({ before: null, after: null });
    expect(typeof result.items[0]!.sequence).toBe('string');
  });

  it('keeps the shared action list aligned with the backend one', () => {
    expect([...AUDIT_ACTION_VALUES]).toEqual([...AUDIT_ACTIONS]);
  });

  it('returns the actor name and the entity label', async () => {
    const { reader, labelReader, useCase } = build();
    reader.search.mockResolvedValue({
      items: [{ ...ROW, actor: 'user-1', entity: 'ImprovementAction', entityId: 'act-1' }],
      total: 1,
    });
    labelReader.resolveActorNames.mockResolvedValue(new Map([['user-1', 'Elena Quispe Huamán']]));
    labelReader.resolveEntityLabels.mockResolvedValue(
      new Map([['ImprovementAction:act-1', 'AM-EPIS-01/2027']]),
    );

    const result = await useCase.execute({ actorId: 'admin-1', page: 1, pageSize: 20 });

    expect(result.items[0]?.actorName).toBe('Elena Quispe Huamán');
    expect(result.items[0]?.entityLabel).toBe('AM-EPIS-01/2027');
  });

  it('returns Sistema for the system actor', async () => {
    const { reader, labelReader, useCase } = build();
    reader.search.mockResolvedValue({
      items: [{ ...ROW, actor: 'system' }],
      total: 1,
    });
    labelReader.resolveActorNames.mockResolvedValue(new Map([['system', 'Sistema']]));

    const result = await useCase.execute({ actorId: 'admin-1', page: 1, pageSize: 20 });

    expect(result.items[0]?.actorName).toBe('Sistema');
  });

  it('returns null labels when the record no longer exists', async () => {
    const { useCase } = build();

    const result = await useCase.execute({ actorId: 'admin-1', page: 1, pageSize: 20 });

    expect(result.items[0]?.actorName).toBeNull();
    expect(result.items[0]?.entityLabel).toBeNull();
  });

  it('keeps the technical identifiers', async () => {
    const { labelReader, useCase } = build();
    labelReader.resolveActorNames.mockResolvedValue(new Map([['user-1', 'Elena Quispe']]));

    const result = await useCase.execute({ actorId: 'admin-1', page: 1, pageSize: 20 });

    expect(result.items[0]?.actor).toBe('user-1');
    expect(result.items[0]?.entity).toBe('Parameter');
    expect(result.items[0]?.entityId).toBe('p-1');
  });
});
