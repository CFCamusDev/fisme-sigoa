import { describe, expect, it } from 'vitest';
import {
  AUDIT_ACTION_VALUES,
  auditLogPageSchema,
  auditLogQuerySchema,
  auditVerificationSchema,
  auditVerifyBodySchema,
} from './audit-log.js';

describe('auditLogQuerySchema', () => {
  it('applies defaults and accepts every filter', () => {
    const parsed = auditLogQuerySchema.parse({
      actor: 'user-1',
      entity: 'User',
      action: 'UPDATE',
      from: '2026-02-01',
      to: '2026-02-28',
      sequence: '12',
    });
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(20);
    expect(parsed.sequence).toBe('12');
  });

  it('treats empty text filters as absent', () => {
    const parsed = auditLogQuerySchema.parse({ actor: '  ', entity: '' });
    expect(parsed.actor).toBeUndefined();
    expect(parsed.entity).toBeUndefined();
  });

  it.each([
    ['pageSize 0', { pageSize: '0' }],
    ['pageSize 101', { pageSize: '101' }],
    ['pageSize huge', { pageSize: '1000000' }],
    ['page 0', { page: '0' }],
    ['actor too long', { actor: 'a'.repeat(129) }],
    ['entity too long', { entity: 'e'.repeat(101) }],
    ['unknown action', { action: 'DROP_TABLE' }],
    ['nonexistent date', { from: '2026-02-31' }],
    ['malformed date', { to: '01/02/2026' }],
    ['negative sequence', { sequence: '-1' }],
    ['non numeric sequence', { sequence: 'abc' }],
    ['sequence with leading zero', { sequence: '012' }],
    ['unknown field', { role: 'ADMIN' }],
  ])('rejects %s', (_name, input) => {
    expect(auditLogQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('auditLogPageSchema', () => {
  const item = {
    id: 'a1',
    sequence: '9007199254740993',
    occurredAt: '2026-12-10T10:00:00.000Z',
    actor: 'user-1',
    actorName: null,
    ip: null,
    requestId: null,
    action: 'CREATE',
    entity: 'User',
    entityId: 'u1',
    entityLabel: null,
    before: null,
    after: { name: 'Ana' },
    previousHash: null,
    hash: 'h'.repeat(64),
  };

  it('accepts an empty page and a record with nullable fields beyond 2^53', () => {
    expect(
      auditLogPageSchema.safeParse({ items: [], page: 1, pageSize: 20, total: 0 }).success,
    ).toBe(true);
    expect(
      auditLogPageSchema.safeParse({ items: [item], page: 1, pageSize: 20, total: 1 }).success,
    ).toBe(true);
  });

  it('rejects unknown fields in a record', () => {
    const result = auditLogPageSchema.safeParse({
      items: [{ ...item, password: 'x' }],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    expect(result.success).toBe(false);
  });

  it('keeps the actions aligned with the contract list', () => {
    expect(AUDIT_ACTION_VALUES).toHaveLength(12);
  });
});

describe('audit verification contracts', () => {
  it('accepts only an empty body', () => {
    expect(auditVerifyBodySchema.safeParse({}).success).toBe(true);
    expect(auditVerifyBodySchema.safeParse(undefined).success).toBe(true);
    expect(auditVerifyBodySchema.safeParse({ force: true }).success).toBe(false);
  });

  it('requires firstInvalid exactly when the chain is invalid', () => {
    const at = '2026-12-10T10:00:00.000Z';
    expect(
      auditVerificationSchema.safeParse({
        valid: true,
        checked: 0,
        verifiedAt: at,
        firstInvalid: null,
      }).success,
    ).toBe(true);
    expect(
      auditVerificationSchema.safeParse({
        valid: false,
        checked: 4,
        verifiedAt: at,
        firstInvalid: { sequence: '5', reason: 'HASH_MISMATCH' },
      }).success,
    ).toBe(true);
    expect(
      auditVerificationSchema.safeParse({
        valid: false,
        checked: 4,
        verifiedAt: at,
        firstInvalid: null,
      }).success,
    ).toBe(false);
    expect(
      auditVerificationSchema.safeParse({
        valid: true,
        checked: 4,
        verifiedAt: at,
        firstInvalid: { sequence: '5', reason: 'HASH_MISMATCH' },
      }).success,
    ).toBe(false);
  });
});
