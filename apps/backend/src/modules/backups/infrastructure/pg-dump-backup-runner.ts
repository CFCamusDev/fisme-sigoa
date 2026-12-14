import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { PassThrough, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { BackupRunFailedError } from '../domain/errors/backup-errors.js';
import { assertValidBackupFileName } from '../domain/policies/backup-file-name.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import type { BackupRunner, BackupRunResult } from '../domain/ports/backup-runner.js';
import { buildPgConnectionEnvironment } from './pg-connection.js';

export interface PgDumpBackupRunnerOptions {
  readonly databaseUrl: string;
  readonly backupDir: string;
  readonly pgDumpPath: string;
  readonly timeoutMs: number;
  readonly logger: BackupLogger;
  /** Argumentos previos al volcado (solo para pruebas con un ejecutable falso). */
  readonly executableArgs?: readonly string[];
}

/** Subcarpeta de los backups manuales dentro de `BACKUP_DIR`. */
export const MANUAL_BACKUP_SUBDIRECTORY = 'manual';
const STDERR_LOG_LIMIT = 4096;

function getErrorCode(error: unknown): string | undefined {
  if (error !== null && typeof error === 'object' && 'code' in error) {
    const { code } = error as { code?: unknown };
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Genera el volcado con `pg_dump` (RS-075, D2 y D3 del tramo 2). Proceso hijo asíncrono sin shell:
 * la salida se comprime con gzip, se mide y se hashea sobre el mismo flujo mientras se escribe en
 * `<nombre>.partial`; solo con salida 0 se renombra al nombre final, de modo que nunca existe un
 * archivo «completo» truncado. Un código distinto de 0 o el tiempo agotado borran el parcial y
 * lanzan `BackupRunFailedError` con un motivo cerrado; el `stderr` va únicamente al registro técnico.
 */
export class PgDumpBackupRunner implements BackupRunner {
  constructor(private readonly options: PgDumpBackupRunnerOptions) {}

  async run(input: { fileName: string }): Promise<BackupRunResult> {
    assertValidBackupFileName(input.fileName);
    const environment = buildPgConnectionEnvironment(this.options.databaseUrl);
    const directory = path.join(this.options.backupDir, MANUAL_BACKUP_SUBDIRECTORY);
    const finalPath = path.join(directory, input.fileName);
    const partialPath = `${finalPath}.partial`;
    try {
      await mkdir(directory, { recursive: true });
    } catch (error) {
      this.options.logger.error(
        {
          reason: 'DUMP_FAILED',
          storageErrorCode: getErrorCode(error),
          storageError: error instanceof Error ? error.message : undefined,
        },
        'pg_dump storage directory could not be created',
      );
      throw new BackupRunFailedError('DUMP_FAILED');
    }

    const child = spawn(
      this.options.pgDumpPath,
      [...(this.options.executableArgs ?? []), '--format=plain', '--no-owner', '--no-privileges'],
      {
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        // Entorno mínimo: nunca se hereda el del servidor (secretos de JWT, correo, etc.).
        env: {
          ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
          ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
          ...environment,
        },
      },
    );

    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < STDERR_LOG_LIMIT) {
        stderr += chunk.toString('utf8').slice(0, STDERR_LOG_LIMIT - stderr.length);
      }
    });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, this.options.timeoutMs);

    const abort = new AbortController();
    const hash = createHash('sha256');
    let sizeBytes = 0;
    const meter = new PassThrough();
    meter.on('data', (chunk: Buffer) => {
      hash.update(chunk);
      sizeBytes += chunk.length;
    });

    const exited = new Promise<{ code: number | null; error?: unknown }>((resolve) => {
      child.once('error', (error) => {
        abort.abort();
        resolve({ code: null, error });
      });
      child.once('close', (code) => resolve({ code }));
    });
    const written = pipeline(
      child.stdout as Readable,
      createGzip(),
      meter,
      createWriteStream(partialPath, { flags: 'w', mode: 0o640 }),
      { signal: abort.signal },
    ).then(
      () => undefined,
      (error: unknown) => ({ error }),
    );

    const [exit, writeResult] = await Promise.all([exited, written]);
    clearTimeout(timer);

    const failure = timedOut
      ? 'TIMEOUT'
      : exit.error !== undefined || exit.code !== 0 || writeResult !== undefined
        ? 'DUMP_FAILED'
        : null;
    if (failure) {
      await rm(partialPath, { force: true });
      this.options.logger.error(
        {
          reason: failure,
          exitCode: exit.code,
          spawnErrorCode: getErrorCode(exit.error),
          spawnError: exit.error instanceof Error ? exit.error.message : undefined,
          writeErrorCode: getErrorCode(writeResult?.error),
          writeError: writeResult?.error instanceof Error ? writeResult.error.message : undefined,
          stderr,
        },
        'pg_dump did not complete',
      );
      throw new BackupRunFailedError(failure);
    }

    await rename(partialPath, finalPath);
    return { sizeBytes, sha256: hash.digest('hex') };
  }
}
