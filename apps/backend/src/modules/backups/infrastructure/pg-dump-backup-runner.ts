import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { PassThrough, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import type { BackupFailureReason } from '../domain/entities/backup-record.js';
import { BackupRunFailedError } from '../domain/errors/backup-errors.js';
import { assertValidBackupFileName } from '../domain/policies/backup-file-name.js';
import { sanitizeDumpStderr } from '../domain/policies/sanitize-dump-stderr.js';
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
const STORAGE_ERROR_CODES = new Set(['EACCES', 'EROFS', 'ENOENT', 'ENOTDIR', 'EEXIST']);
const INSUFFICIENT_SPACE_PATTERN = /no space left on device|disk full/i;
const DATABASE_UNREACHABLE_PATTERN =
  /could not connect|connection refused|password authentication failed|could not translate host name/i;

function getErrorCode(error: unknown): string | undefined {
  if (error !== null && typeof error === 'object' && 'code' in error) {
    const { code } = error as { code?: unknown };
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function classifyBackupFailure(input: {
  timedOut: boolean;
  spawnErrorCode?: string;
  writeErrorCode?: string;
  hasExitError: boolean;
  exitCode: number | null;
  hasWriteError: boolean;
  stderr: string;
}): BackupFailureReason | null {
  if (input.timedOut) {
    return 'TIMEOUT';
  }
  if (input.spawnErrorCode === 'ENOENT') {
    return 'TOOL_MISSING';
  }
  if (input.writeErrorCode === 'ENOSPC' || INSUFFICIENT_SPACE_PATTERN.test(input.stderr)) {
    return 'INSUFFICIENT_SPACE';
  }
  if (input.writeErrorCode && STORAGE_ERROR_CODES.has(input.writeErrorCode)) {
    return 'STORAGE_NOT_WRITABLE';
  }
  if (!input.hasExitError && input.exitCode === 0 && !input.hasWriteError) {
    return null;
  }
  if (DATABASE_UNREACHABLE_PATTERN.test(input.stderr)) {
    return 'DATABASE_UNREACHABLE';
  }
  return 'DUMP_FAILED';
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
      const storageErrorCode = getErrorCode(error);
      let reason: BackupFailureReason = 'DUMP_FAILED';
      if (storageErrorCode === 'ENOSPC') {
        reason = 'INSUFFICIENT_SPACE';
      } else if (storageErrorCode && STORAGE_ERROR_CODES.has(storageErrorCode)) {
        reason = 'STORAGE_NOT_WRITABLE';
      }
      this.options.logger.error(
        {
          reason,
          directory,
          storageErrorCode,
          storageError: error instanceof Error ? error.message : undefined,
        },
        'pg_dump storage directory could not be created',
      );
      throw new BackupRunFailedError(reason);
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

    const spawnErrorCode = getErrorCode(exit.error);
    const writeErrorCode = getErrorCode(writeResult?.error);
    const failure = classifyBackupFailure({
      timedOut,
      spawnErrorCode,
      writeErrorCode,
      hasExitError: exit.error !== undefined,
      exitCode: exit.code,
      hasWriteError: writeResult !== undefined,
      stderr,
    });
    if (failure) {
      await rm(partialPath, { force: true });
      this.options.logger.error(
        {
          reason: failure,
          directory,
          finalPath,
          pgDumpPath: this.options.pgDumpPath,
          exitCode: exit.code,
          spawnErrorCode,
          spawnError: exit.error instanceof Error ? exit.error.message : undefined,
          writeErrorCode,
          writeError: writeResult?.error instanceof Error ? writeResult.error.message : undefined,
          stderr: sanitizeDumpStderr(stderr),
        },
        'pg_dump did not complete',
      );
      throw new BackupRunFailedError(failure);
    }

    await rename(partialPath, finalPath);
    return { sizeBytes, sha256: hash.digest('hex') };
  }
}
