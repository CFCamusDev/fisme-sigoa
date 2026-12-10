import { describe, expect, it } from 'vitest';
import {
  BACKUP_ID_MAX_LENGTH,
  BACKUP_PAGE_SIZE_MAX,
  backupIdParamSchema,
  backupListQuerySchema,
  backupPageSchema,
  backupSchema,
  executeBackupBodySchema,
} from './backups.js';

const completed = {
  id: 'ckbackup0001',
  type: 'MANUAL',
  status: 'COMPLETED',
  fileName: 'sigoa-manual-20261201-020000-ckbackup0001.sql.gz',
  sizeBytes: 2048,
  sha256: 'a'.repeat(64),
  startedAt: '2026-12-01T02:00:00.000Z',
  completedAt: '2026-12-01T02:00:05.000Z',
  requestedByName: 'Alba Prueba Ficticia',
  failureReason: null,
  fileAvailable: true,
};

describe('backupListQuerySchema', () => {
  it('applies defaults', () => {
    expect(backupListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('rejects unknown fields and out-of-bounds pagination', () => {
    expect(backupListQuerySchema.safeParse({ extra: '1' }).success).toBe(false);
    expect(backupListQuerySchema.safeParse({ pageSize: BACKUP_PAGE_SIZE_MAX + 1 }).success).toBe(
      false,
    );
    expect(backupListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(backupListQuerySchema.safeParse({ page: '1.5' }).success).toBe(false);
  });
});

describe('backupIdParamSchema', () => {
  it('bounds the identifier length and rejects unknown fields', () => {
    expect(backupIdParamSchema.safeParse({ id: 'ckbackup0001' }).success).toBe(true);
    expect(backupIdParamSchema.safeParse({ id: '' }).success).toBe(false);
    expect(
      backupIdParamSchema.safeParse({ id: 'x'.repeat(BACKUP_ID_MAX_LENGTH + 1) }).success,
    ).toBe(false);
    expect(backupIdParamSchema.safeParse({ id: 'a', other: 1 }).success).toBe(false);
  });
});

describe('executeBackupBodySchema', () => {
  it('accepts an absent or empty body and rejects any field', () => {
    expect(executeBackupBodySchema.safeParse(undefined).success).toBe(true);
    expect(executeBackupBodySchema.safeParse({}).success).toBe(true);
    expect(executeBackupBodySchema.safeParse({ fileName: '../../etc/passwd' }).success).toBe(false);
  });
});

describe('backupSchema', () => {
  it('accepts a completed backup', () => {
    expect(backupSchema.parse(completed)).toEqual(completed);
  });

  it('accepts incomplete but valid backup entries', () => {
    const inProgress = {
      ...completed,
      status: 'IN_PROGRESS',
      sizeBytes: null,
      sha256: null,
      completedAt: null,
    };
    const automatic = { ...completed, type: 'AUTOMATIC', requestedByName: null };
    const failed = {
      ...inProgress,
      status: 'FAILED',
      failureReason: 'TIMEOUT',
      fileAvailable: false,
    };

    expect(backupSchema.safeParse(inProgress).success).toBe(true);
    expect(backupSchema.safeParse(automatic).success).toBe(true);
    expect(backupSchema.safeParse(failed).success).toBe(true);
  });

  it('rejects unknown fields, a malformed checksum and unknown enum values', () => {
    expect(backupSchema.safeParse({ ...completed, email: 'a@example.test' }).success).toBe(false);
    expect(backupSchema.safeParse({ ...completed, sha256: 'xyz' }).success).toBe(false);
    expect(backupSchema.safeParse({ ...completed, status: 'RUNNING' }).success).toBe(false);
    expect(backupSchema.safeParse({ ...completed, sizeBytes: -1 }).success).toBe(false);
  });
});

describe('backupPageSchema', () => {
  it('bounds the page and rejects more items than the maximum', () => {
    const page = { items: [completed], page: 1, pageSize: 20, total: 1 };
    expect(backupPageSchema.parse(page).total).toBe(1);
    const tooMany = {
      ...page,
      items: Array.from({ length: BACKUP_PAGE_SIZE_MAX + 1 }, () => completed),
    };
    expect(backupPageSchema.safeParse(tooMany).success).toBe(false);
  });
});
