import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { BackupLogger } from '../domain/ports/backup-logger.js';

export interface VerifyBackupEnvironmentInput {
  readonly backupDir: string;
  readonly pgDumpPath: string;
  readonly logger: BackupLogger;
  readonly timeoutMs?: number;
  readonly executableArgs?: readonly string[];
}

export interface BackupEnvironmentStatus {
  readonly directoryWritable: boolean;
  readonly pgDumpAvailable: boolean;
}

const DEFAULT_STARTUP_PROBE_TIMEOUT_MS = 5000;

function getErrorCode(error: unknown): string | undefined {
  if (error !== null && typeof error === 'object' && 'code' in error) {
    const { code } = error as { code?: unknown };
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

async function probePgDumpVersion(input: {
  readonly pgDumpPath: string;
  readonly timeoutMs: number;
  readonly executableArgs?: readonly string[];
}): Promise<{
  ok: boolean;
  version?: string;
  errorCode?: string;
  exitCode?: number | null;
  errorMessage?: string;
}> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(input.pgDumpPath, [...(input.executableArgs ?? []), '--version'], {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
      },
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({ ok: false, errorCode: 'ETIMEDOUT', errorMessage: 'pg_dump --version timed out' });
      }
    }, input.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 256) {
        stdout += chunk.toString('utf8');
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 512) {
        stderr += chunk.toString('utf8');
      }
    });

    child.once('error', (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          ok: false,
          errorCode: getErrorCode(error),
          errorMessage: error instanceof Error ? error.message : String(error),
        });
      }
    });

    child.once('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (code === 0) {
          resolve({ ok: true, version: stdout.trim() });
        } else {
          resolve({
            ok: false,
            exitCode: code,
            errorMessage: stderr.trim() || `pg_dump --version exited with code ${String(code)}`,
          });
        }
      }
    });
  });
}

/**
 * Verifica en el arranque del backend que `BACKUP_DIR` exista (creándolo con `recursive`), sea
 * escribible y que `pg_dump` responda a `--version`. Nunca lanza excepciones para no tumbar la API.
 */
export async function verifyBackupEnvironment(
  input: VerifyBackupEnvironmentInput,
): Promise<BackupEnvironmentStatus> {
  const resolvedDir = path.resolve(input.backupDir);
  let directoryWritable = false;

  try {
    await mkdir(resolvedDir, { recursive: true });
    const probeFile = path.join(resolvedDir, `.write-probe-${process.pid}-${Date.now()}`);
    await writeFile(probeFile, 'ok');
    await rm(probeFile, { force: true });
    directoryWritable = true;
  } catch (error) {
    const errorCode = getErrorCode(error);
    input.logger.warn?.(
      {
        backupDir: resolvedDir,
        errorCode,
        errorMessage: error instanceof Error ? error.message : String(error),
      },
      'BACKUP_DIR no existe o no es escribible; los respaldos manuales fallarán hasta corregirlo',
    );
  }

  const pgDumpProbe = await probePgDumpVersion({
    pgDumpPath: input.pgDumpPath,
    timeoutMs: input.timeoutMs ?? DEFAULT_STARTUP_PROBE_TIMEOUT_MS,
    ...(input.executableArgs ? { executableArgs: input.executableArgs } : {}),
  });

  if (!pgDumpProbe.ok) {
    input.logger.warn?.(
      {
        pgDumpPath: input.pgDumpPath,
        errorCode: pgDumpProbe.errorCode,
        exitCode: pgDumpProbe.exitCode,
        errorMessage: pgDumpProbe.errorMessage,
      },
      'pg_dump no respondió a --version; los respaldos manuales fallarán hasta configurar BACKUP_PG_DUMP_PATH o instalar el cliente de PostgreSQL',
    );
  }

  if (directoryWritable && pgDumpProbe.ok) {
    input.logger.info?.(
      {
        backupDir: resolvedDir,
        pgDumpPath: input.pgDumpPath,
        pgDumpVersion: pgDumpProbe.version,
      },
      'Entorno de respaldos manuales verificado',
    );
  }

  return { directoryWritable, pgDumpAvailable: pgDumpProbe.ok };
}
