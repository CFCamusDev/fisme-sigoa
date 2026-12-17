import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { BackupRunFailedError } from '../domain/errors/backup-errors.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import { buildPgConnectionEnvironment } from './pg-connection.js';
import { PgDumpBackupRunner } from './pg-dump-backup-runner.js';

// Un «pg_dump» falso en Node: el modo llega como primer argumento y el resto son los del volcado.
const FAKE_PG_DUMP = `
const mode = process.argv[2];
if (mode === 'ok') {
  process.stdout.write('-- fake dump\\nSELECT 1;\\n');
} else if (mode === 'echo') {
  process.stdout.write(JSON.stringify({
    args: process.argv.slice(3),
    env: {
      PGHOST: process.env.PGHOST,
      PGPORT: process.env.PGPORT,
      PGUSER: process.env.PGUSER,
      PGPASSWORD: process.env.PGPASSWORD,
      PGDATABASE: process.env.PGDATABASE,
      LEAKED: process.env.SIGOA_TEST_LEAK,
    },
  }));
} else if (mode === 'fail') {
  process.stdout.write('partial output');
  process.stderr.write('connection to postgresql://user:secret@db/app failed');
  process.exit(2);
} else if (mode === 'no-space') {
  process.stderr.write('pg_dump: error: could not write to output file: No space left on device\\n');
  process.exit(1);
} else if (mode === 'conn-refused') {
  process.stderr.write(
    'pg_dump: error: connection to server at "db.internal", port 5432 failed: Connection refused\\n',
  );
  process.exit(1);
} else if (mode === 'hang') {
  process.stdout.write('x');
  setInterval(() => {}, 1000);
}
`;

/** URL con credenciales ficticias armada por partes (el valor codificado no aparece en el código). */
function buildDatabaseUrl(user: string, password: string, base: string): string {
  const url = new URL(base);
  url.username = user;
  url.password = password;
  return url.toString();
}

const DATABASE_URL = buildDatabaseUrl(
  'app_user',
  'p@ss word',
  'postgresql://db.internal:5433/sigoa?schema=public',
);
const FILE_NAME = 'sigoa-manual-20261201-020000-backup-1.sql.gz';

describe('PgDumpBackupRunner', () => {
  let directory = '';
  let script = '';
  const logger = mock<BackupLogger>();

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'sigoa-backup-runner-'));
    script = path.join(directory, 'fake-pg-dump.cjs');
    await writeFile(script, FAKE_PG_DUMP);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  function createRunner(mode: string, timeoutMs = 1500) {
    return new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: path.join(directory, 'backups'),
      pgDumpPath: process.execPath,
      executableArgs: [script, mode],
      timeoutMs,
      logger,
    });
  }

  const manualDirectory = () => path.join(directory, 'backups', 'manual');

  it('writes a gzip file with the right size and checksum', async () => {
    const result = await createRunner('ok').run({ fileName: FILE_NAME });

    const content = await readFile(path.join(manualDirectory(), FILE_NAME));
    expect(result.sizeBytes).toBe(content.length);
    expect(result.sha256).toBe(createHash('sha256').update(content).digest('hex'));
    expect(gunzipSync(content).toString()).toContain('SELECT 1;');
    expect(await readdir(manualDirectory())).toEqual([FILE_NAME]);
  }, 2000);

  it('renames the partial file only after exit code 0', async () => {
    const runner = createRunner('ok');

    const running = runner.run({ fileName: FILE_NAME });
    await running;

    // Nunca queda el parcial: el nombre final solo aparece al terminar bien.
    expect((await readdir(manualDirectory())).some((name) => name.endsWith('.partial'))).toBe(
      false,
    );
  }, 2000);

  it('fails with a sanitized error and removes the partial file on a non-zero exit', async () => {
    const error = await createRunner('fail')
      .run({ fileName: FILE_NAME })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(BackupRunFailedError);
    expect((error as BackupRunFailedError).reason).toBe('DUMP_FAILED');
    expect((error as Error).message).not.toContain('secret');
    expect(JSON.stringify(error)).not.toContain('secret');
    expect(await readdir(manualDirectory())).toEqual([]);
  }, 2000);

  it('never puts stderr in the error message', async () => {
    const error = await createRunner('fail')
      .run({ fileName: FILE_NAME })
      .then(
        () => null,
        (caught: unknown) => caught as Error,
      );

    expect(error?.message).toBe('Backup run failed: DUMP_FAILED');
    // El detalle técnico sí va al registro, acotado.
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'DUMP_FAILED', exitCode: 2 }),
      'pg_dump did not complete',
    );
  }, 2000);

  it('kills the process on timeout and leaves no partial file', async () => {
    const error = await createRunner('hang', 300)
      .run({ fileName: FILE_NAME })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(BackupRunFailedError);
    expect((error as BackupRunFailedError).reason).toBe('TIMEOUT');
    expect(await readdir(manualDirectory())).toEqual([]);
  }, 2000);

  it('passes the connection by environment and never in arguments', async () => {
    process.env.SIGOA_TEST_LEAK = 'server-secret';
    try {
      await createRunner('echo').run({ fileName: FILE_NAME });
    } finally {
      delete process.env.SIGOA_TEST_LEAK;
    }

    const echoed = JSON.parse(
      gunzipSync(await readFile(path.join(manualDirectory(), FILE_NAME))).toString(),
    ) as { args: string[]; env: Record<string, string | undefined> };
    expect(echoed.env).toMatchObject({
      PGHOST: 'db.internal',
      PGPORT: '5433',
      PGUSER: 'app_user',
      PGPASSWORD: 'p@ss word',
      PGDATABASE: 'sigoa',
    });
    expect(echoed.env.LEAKED).toBeUndefined();
    expect(echoed.args).toEqual(['--format=plain', '--no-owner', '--no-privileges']);
    expect(echoed.args.join(' ')).not.toMatch(/p@ss|p%40ss|postgres/);
  }, 2000);

  it('fails with a typed error when the executable does not exist', async () => {
    const runner = new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: path.join(directory, 'backups'),
      pgDumpPath: path.join(directory, 'missing-pg-dump'),
      timeoutMs: 1500,
      logger,
    });

    await expect(runner.run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'TOOL_MISSING',
    });
    expect(await readdir(manualDirectory())).toEqual([]);
  }, 2000);

  it('logs the spawn error code when the executable does not exist', async () => {
    const runner = new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: path.join(directory, 'backups'),
      pgDumpPath: path.join(directory, 'missing-pg-dump'),
      timeoutMs: 1500,
      logger,
    });

    await expect(runner.run({ fileName: FILE_NAME })).rejects.toBeInstanceOf(BackupRunFailedError);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'TOOL_MISSING',
        spawnErrorCode: 'ENOENT',
      }),
      'pg_dump did not complete',
    );
  }, 2000);

  it('logs the storage error code when the directory cannot be created', async () => {
    const fileAsBackupDir = path.join(directory, 'not-a-directory');
    await writeFile(fileAsBackupDir, 'locked');
    const runner = new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: fileAsBackupDir,
      pgDumpPath: process.execPath,
      executableArgs: [script, 'ok'],
      timeoutMs: 1500,
      logger,
    });

    await expect(runner.run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'STORAGE_NOT_WRITABLE',
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'STORAGE_NOT_WRITABLE',
        storageErrorCode: expect.stringMatching(/^(EEXIST|ENOTDIR|EACCES|ENOENT)$/),
      }),
      'pg_dump storage directory could not be created',
    );
  }, 2000);

  it('classifies a missing pg_dump as TOOL_MISSING', async () => {
    const runner = new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: path.join(directory, 'backups'),
      pgDumpPath: path.join(directory, 'no-pg-dump'),
      timeoutMs: 1500,
      logger,
    });

    await expect(runner.run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'TOOL_MISSING',
    });
  }, 2000);

  it('classifies an unwritable directory as STORAGE_NOT_WRITABLE and logs directory and error code', async () => {
    const lockedPath = path.join(directory, 'locked-dir');
    await writeFile(lockedPath, 'not-a-dir');
    const runner = new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: lockedPath,
      pgDumpPath: process.execPath,
      executableArgs: [script, 'ok'],
      timeoutMs: 1500,
      logger,
    });

    await expect(runner.run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'STORAGE_NOT_WRITABLE',
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'STORAGE_NOT_WRITABLE',
        directory: path.join(lockedPath, 'manual'),
        storageErrorCode: expect.stringMatching(/^(EEXIST|ENOTDIR|EACCES|ENOENT)$/),
      }),
      'pg_dump storage directory could not be created',
    );
  }, 2000);

  it('classifies disk full stderr as INSUFFICIENT_SPACE', async () => {
    await expect(createRunner('no-space').run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'INSUFFICIENT_SPACE',
    });
  }, 2000);

  it('classifies a refused connection as DATABASE_UNREACHABLE', async () => {
    await expect(createRunner('conn-refused').run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'DATABASE_UNREACHABLE',
    });
  }, 2000);

  it('keeps DUMP_FAILED for other exits', async () => {
    await expect(createRunner('fail').run({ fileName: FILE_NAME })).rejects.toMatchObject({
      reason: 'DUMP_FAILED',
    });
  }, 2000);

  it('rejects a file name that could escape the backups directory', async () => {
    await expect(createRunner('ok').run({ fileName: '../escape.sql.gz' })).rejects.toThrow();
  }, 2000);

  it('creates a missing nested relative backup directory when pg_dump succeeds', async () => {
    const nestedRelativeDir = path.relative(
      process.cwd(),
      path.join(directory, 'nested', 'relative-backups'),
    );
    const runner = new PgDumpBackupRunner({
      databaseUrl: DATABASE_URL,
      backupDir: nestedRelativeDir,
      pgDumpPath: process.execPath,
      executableArgs: [script, 'ok'],
      timeoutMs: 1500,
      logger,
    });

    const result = await runner.run({ fileName: FILE_NAME });

    const written = await readFile(path.join(nestedRelativeDir, 'manual', FILE_NAME));
    expect(result.sizeBytes).toBe(written.length);
    expect(gunzipSync(written).toString()).toContain('SELECT 1;');
  }, 2000);
});

describe('buildPgConnectionEnvironment', () => {
  it('defaults the port and ignores the prisma schema parameter', () => {
    expect(
      buildPgConnectionEnvironment(
        buildDatabaseUrl('u', 'p', 'postgresql://localhost/db?schema=public'),
      ),
    ).toEqual({
      PGHOST: 'localhost',
      PGPORT: '5432',
      PGUSER: 'u',
      PGPASSWORD: 'p',
      PGDATABASE: 'db',
    });
  });

  it('rejects a value that is not a postgres url', () => {
    expect(() => buildPgConnectionEnvironment('not a url')).toThrow(BackupRunFailedError);
    expect(() => buildPgConnectionEnvironment('mysql://h/db')).toThrow(BackupRunFailedError);
    expect(() => buildPgConnectionEnvironment('postgresql://h/')).toThrow(BackupRunFailedError);
  });
});
