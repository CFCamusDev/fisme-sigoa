import { describe, expect, it } from 'vitest';
import { InvalidBackupFileNameError } from '../errors/backup-errors.js';
import {
  assertValidBackupFileName,
  buildManualBackupFileName,
  isValidBackupFileName,
} from './backup-file-name.js';

describe('buildManualBackupFileName', () => {
  it('builds a UTC timestamped name with the record id', () => {
    const name = buildManualBackupFileName(new Date('2026-12-01T02:03:04.000Z'), 'abc-123');
    expect(name).toBe('sigoa-manual-20261201-020304-abc-123.sql.gz');
    expect(isValidBackupFileName(name)).toBe(true);
  });

  it('rejects an id that could escape the backups directory', () => {
    const startedAt = new Date('2026-12-01T02:03:04.000Z');
    expect(() => buildManualBackupFileName(startedAt, '../x')).toThrow(InvalidBackupFileNameError);
    expect(() => buildManualBackupFileName(startedAt, 'a\\b')).toThrow(InvalidBackupFileNameError);
    expect(() => buildManualBackupFileName(startedAt, '')).toThrow(InvalidBackupFileNameError);
  });
});

describe('isValidBackupFileName', () => {
  it('accepts automatic and manual names', () => {
    expect(isValidBackupFileName('sigoa-20261201-020000.sql.gz')).toBe(true);
    expect(isValidBackupFileName('sigoa_db-latest.sql.gz')).toBe(true);
  });

  it('rejects separators, traversal, hidden files and other extensions', () => {
    for (const name of [
      '../a.sql.gz',
      'a/b.sql.gz',
      'a\\b.sql.gz',
      '..sql.gz',
      '.hidden.sql.gz',
      'a..b.sql.gz',
      'dump.sql',
      'dump.sql.gz.exe',
      '',
      `${'a'.repeat(200)}.sql.gz`,
    ]) {
      expect(isValidBackupFileName(name), name).toBe(false);
    }
    expect(() => assertValidBackupFileName('../a.sql.gz')).toThrow(InvalidBackupFileNameError);
  });
});
