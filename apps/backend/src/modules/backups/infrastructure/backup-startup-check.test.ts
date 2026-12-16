import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import { verifyBackupEnvironment } from './backup-startup-check.js';

describe('verifyBackupEnvironment (HU-096, T-096-55)', () => {
  let directory = '';
  let fakePgDump = '';

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'sigoa-backup-startup-'));
    fakePgDump = path.join(directory, 'fake-pg-dump.cjs');
    await writeFile(
      fakePgDump,
      "if (process.argv.includes('--version')) { console.log('pg_dump (PostgreSQL) 16.16'); process.exit(0); } process.exit(1);",
    );
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('creates missing BACKUP_DIR recursively and verifies pg_dump --version without throwing', async () => {
    const logger: BackupLogger = {
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
    };
    const missingDir = path.join(directory, 'nested', 'backups');

    const status = await verifyBackupEnvironment({
      backupDir: missingDir,
      pgDumpPath: process.execPath,
      executableArgs: [fakePgDump],
      logger,
    });

    expect(status).toEqual({ directoryWritable: true, pgDumpAvailable: true });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        backupDir: path.resolve(missingDir),
        pgDumpVersion: 'pg_dump (PostgreSQL) 16.16',
      }),
      'Entorno de respaldos manuales verificado',
    );
  });

  it('logs clear warnings when BACKUP_DIR is not writable and pg_dump is missing without throwing', async () => {
    const logger: BackupLogger = {
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
    };
    const fileAsDir = path.join(directory, 'not-a-directory');
    await writeFile(fileAsDir, 'occupied');

    const status = await verifyBackupEnvironment({
      backupDir: fileAsDir,
      pgDumpPath: path.join(directory, 'missing-pg-dump'),
      logger,
    });

    expect(status).toEqual({ directoryWritable: false, pgDumpAvailable: false });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        backupDir: path.resolve(fileAsDir),
        errorCode: expect.stringMatching(/^(EEXIST|ENOTDIR|EACCES|ENOENT)$/),
      }),
      expect.stringContaining('BACKUP_DIR no existe o no es escribible'),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        pgDumpPath: path.join(directory, 'missing-pg-dump'),
        errorCode: 'ENOENT',
      }),
      expect.stringContaining('pg_dump no respondió a --version'),
    );
  });
});
