import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { BackupFileMissingError } from '../domain/errors/backup-errors.js';
import { isValidBackupFileName } from '../domain/policies/backup-file-name.js';
import type {
  AutomaticBackupFile,
  BackupFileContent,
  BackupFileStore,
} from '../domain/ports/backup-file-store.js';
import { MANUAL_BACKUP_SUBDIRECTORY } from './pg-dump-backup-runner.js';

/** Carpetas de `postgres-backup-local` con archivos reales (`last/` solo tiene enlaces y se ignora). */
const AUTOMATIC_SUBDIRECTORIES = ['daily', 'weekly', 'monthly'] as const;
const READABLE_SUBDIRECTORIES = [MANUAL_BACKUP_SUBDIRECTORY, ...AUTOMATIC_SUBDIRECTORIES] as const;

interface ResolvedFile {
  readonly filePath: string;
  readonly sizeBytes: number;
}

function isMissing(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    ['ENOENT', 'ENOTDIR'].includes((error as { code?: string }).code ?? '')
  );
}

/**
 * Archivos de backup en disco (RS-075). Solo resuelve nombres ya validados por la política de
 * dominio, únicamente dentro de las carpetas conocidas de `BACKUP_DIR`, solo archivos regulares
 * (sin seguir enlaces simbólicos) y comprobando con `realpath` que la carpeta real queda dentro
 * de `BACKUP_DIR`. Todo es asíncrono: nada bloquea el ciclo de la petición.
 */
export class FsBackupFileStore implements BackupFileStore {
  constructor(private readonly backupDir: string) {}

  async exists(fileName: string): Promise<boolean> {
    return (await this.resolve(fileName)) !== null;
  }

  async open(fileName: string): Promise<BackupFileContent | null> {
    const resolved = await this.resolve(fileName);
    if (!resolved) {
      return null;
    }
    return { sizeBytes: resolved.sizeBytes, stream: createReadStream(resolved.filePath) };
  }

  async listAutomatic(): Promise<AutomaticBackupFile[]> {
    const byName = new Map<string, AutomaticBackupFile>();
    for (const subdirectory of AUTOMATIC_SUBDIRECTORIES) {
      const directory = path.join(this.backupDir, subdirectory);
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if (isMissing(error)) {
          continue;
        }
        throw error;
      }
      for (const entry of entries) {
        // `isFile()` es falso para enlaces simbólicos; los `.partial` no cumplen el nombre válido.
        if (!entry.isFile() || !isValidBackupFileName(entry.name) || byName.has(entry.name)) {
          continue;
        }
        const resolved = await this.resolve(entry.name, [subdirectory]);
        if (!resolved) {
          continue;
        }
        const stats = await lstat(resolved.filePath);
        byName.set(entry.name, {
          fileName: entry.name,
          sizeBytes: resolved.sizeBytes,
          modifiedAt: stats.mtime,
        });
      }
    }
    return [...byName.values()];
  }

  async computeSha256(fileName: string): Promise<string> {
    const resolved = await this.resolve(fileName);
    if (!resolved) {
      throw new BackupFileMissingError();
    }
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(resolved.filePath)) {
      hash.update(chunk as Buffer);
    }
    return hash.digest('hex');
  }

  private async resolve(
    fileName: string,
    subdirectories: readonly string[] = READABLE_SUBDIRECTORIES,
  ): Promise<ResolvedFile | null> {
    if (!isValidBackupFileName(fileName)) {
      return null;
    }
    let root: string;
    try {
      root = await realpath(this.backupDir);
    } catch (error) {
      if (isMissing(error)) {
        return null;
      }
      throw error;
    }
    for (const subdirectory of subdirectories) {
      const filePath = path.join(this.backupDir, subdirectory, fileName);
      try {
        const stats = await lstat(filePath);
        if (!stats.isFile()) {
          continue;
        }
        const realDirectory = await realpath(path.dirname(filePath));
        const relative = path.relative(root, realDirectory);
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
          continue;
        }
        return { filePath, sizeBytes: stats.size };
      } catch (error) {
        if (!isMissing(error)) {
          throw error;
        }
      }
    }
    return null;
  }
}
