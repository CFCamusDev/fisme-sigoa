import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import crypto from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppRoleLogin } from '../../../test/db/app-role-login.js';
import { useTestDatabase } from '../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../test/factories/authorization.js';
import { createBackupRecordFixture } from '../../../test/factories/backups.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import { buildPgConnectionEnvironment } from './pg-connection.js';
import { MANUAL_BACKUP_SUBDIRECTORY, PgDumpBackupRunner } from './pg-dump-backup-runner.js';

const execFileAsync = promisify(execFile);

const silentLogger: BackupLogger = {
  error: () => undefined,
};

async function hasPgClientTools(pgDumpPath: string): Promise<boolean> {
  try {
    await execFileAsync(pgDumpPath, ['--version']);
    await execFileAsync('psql', ['--version']);
    return true;
  } catch {
    return false;
  }
}

async function queryRowCounts(connectionString: string): Promise<Record<string, number>> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const tables = ['roles', 'permissions', 'role_permissions', 'backup_records'] as const;
    const counts: Record<string, number> = {};
    for (const table of tables) {
      const result = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM "${table}"`,
      );
      counts[table] = Number(result.rows[0]?.count ?? 0);
    }
    return counts;
  } finally {
    await client.end();
  }
}

describe('PgDumpBackupRunner smoke (PostgreSQL real, HU-096, T-096-04)', () => {
  const { databaseUrl, getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const pgDumpPath = process.env.BACKUP_PG_DUMP_PATH ?? 'pg_dump';
  let backupDir = '';

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
    await createBackupRecordFixture(prisma, { fileName: 'sigoa-seed-smoke.sql.gz' });
    backupDir = await mkdtemp(path.join(os.tmpdir(), 'sigoa-smoke-backup-'));
  });

  afterEach(async () => {
    if (backupDir) {
      await rm(backupDir, { recursive: true, force: true });
    }
  });

  async function ensureToolsOrSkipInLocal(): Promise<boolean> {
    const available = await hasPgClientTools(pgDumpPath);
    if (!available) {
      if (process.env.CI === 'true') {
        throw new Error(
          'pg_dump y psql son obligatorios en CI para la prueba de humo real de backups.',
        );
      }
      console.warn(
        '[smoke-backup] AVISO: pg_dump o psql no están disponibles en esta máquina; la prueba real se omite en local (el CI la ejecuta y exige).',
      );
      return false;
    }
    return true;
  }

  it('dumps with the application role', async () => {
    if (!(await ensureToolsOrSkipInLocal())) {
      return;
    }

    const appRole = await createAppRoleLogin(databaseUrl);
    try {
      const fileName = 'sigoa-smoke-role.sql.gz';
      const runner = new PgDumpBackupRunner({
        databaseUrl: appRole.url,
        backupDir,
        pgDumpPath,
        timeoutMs: 25_000,
        logger: silentLogger,
      });

      const result = await runner.run({ fileName });
      const filePath = path.join(backupDir, MANUAL_BACKUP_SUBDIRECTORY, fileName);
      const gzBuffer = await readFile(filePath);

      expect(result.sizeBytes).toBeGreaterThan(0);
      expect(result.sizeBytes).toBe(gzBuffer.length);
      expect(result.sha256).toBe(createHash('sha256').update(gzBuffer).digest('hex'));
      expect(gunzipSync(gzBuffer).toString('utf8')).toContain('PostgreSQL database dump');
    } finally {
      await appRole.drop();
    }
  }, 30_000);

  it('restores the dump into an empty database with the same row counts', async () => {
    if (!(await ensureToolsOrSkipInLocal())) {
      return;
    }

    const appRole = await createAppRoleLogin(databaseUrl);
    const adminClient = new pg.Client({ connectionString: databaseUrl });
    await adminClient.connect();
    const restoreDbName = `sigoa_smoke_restore_${crypto.randomBytes(4).toString('hex')}`;

    try {
      const fileName = 'sigoa-smoke-restore.sql.gz';
      const runner = new PgDumpBackupRunner({
        databaseUrl: appRole.url,
        backupDir,
        pgDumpPath,
        timeoutMs: 25_000,
        logger: silentLogger,
      });
      await runner.run({ fileName });

      const gzBuffer = await readFile(path.join(backupDir, MANUAL_BACKUP_SUBDIRECTORY, fileName));
      const sqlPath = path.join(backupDir, 'restore.sql');
      // pg_dump 17+ (preinstalado en ubuntu-latest) emite transaction_timeout, desconocido en postgres:16.
      const compatibleSql = gunzipSync(gzBuffer)
        .toString('utf8')
        .replace(/^SET transaction_timeout = [^;]+;\r?\n/gm, '');
      await writeFile(sqlPath, compatibleSql, 'utf8');

      await adminClient.query(`CREATE DATABASE "${restoreDbName}"`);
      const restoreUrl = new URL(databaseUrl);
      restoreUrl.pathname = `/${restoreDbName}`;

      const env = buildPgConnectionEnvironment(restoreUrl.toString());
      await execFileAsync('psql', ['-v', 'ON_ERROR_STOP=1', '-f', sqlPath], {
        env: {
          ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
          ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
          ...env,
        },
      });

      const sourceCounts = await queryRowCounts(databaseUrl);
      const restoredCounts = await queryRowCounts(restoreUrl.toString());
      expect(restoredCounts).toEqual(sourceCounts);
      expect(restoredCounts.roles).toBeGreaterThan(0);
      expect(restoredCounts.backup_records).toBe(1);
    } finally {
      await adminClient.query(`DROP DATABASE IF EXISTS "${restoreDbName}"`).catch(() => undefined);
      await adminClient.end();
      await appRole.drop();
    }
  }, 30_000);

  it('leaves no partial file', async () => {
    if (!(await ensureToolsOrSkipInLocal())) {
      return;
    }

    const appRole = await createAppRoleLogin(databaseUrl);
    try {
      const fileName = 'sigoa-smoke-clean.sql.gz';
      const runner = new PgDumpBackupRunner({
        databaseUrl: appRole.url,
        backupDir,
        pgDumpPath,
        timeoutMs: 25_000,
        logger: silentLogger,
      });

      await runner.run({ fileName });
      const files = await readdir(path.join(backupDir, MANUAL_BACKUP_SUBDIRECTORY));
      expect(files).toEqual([fileName]);
    } finally {
      await appRole.drop();
    }
  }, 30_000);
});
