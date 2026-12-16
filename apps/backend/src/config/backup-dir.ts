import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export interface ResolveBackupDirInput {
  readonly configured?: string | undefined;
  readonly cwd?: string;
  readonly backendRoot?: string;
  readonly isDocker?: boolean;
}

/** Detecta si el proceso corre dentro de un contenedor Docker. */
export function isRunningInDocker(): boolean {
  return fs.existsSync('/.dockerenv');
}

/**
 * Resuelve la carpeta raíz de respaldos (`BACKUP_DIR`) de forma uniforme por entorno:
 * - Si viene configurada, respeta rutas absolutas (o POSIX `/...`) y resuelve rutas relativas contra `cwd`.
 * - Si no viene configurada y corre en Docker, usa `/backups`.
 * - Si no viene configurada y corre fuera de Docker (local), usa `<backendRoot>/backups`.
 */
export function resolveBackupDir(input: ResolveBackupDirInput = {}): string {
  const trimmed = input.configured?.trim();
  if (trimmed && trimmed.length > 0) {
    if (path.isAbsolute(trimmed) || trimmed.startsWith('/')) {
      return trimmed;
    }
    return path.resolve(input.cwd ?? process.cwd(), trimmed);
  }

  const inDocker = input.isDocker ?? isRunningInDocker();
  if (inDocker) {
    return '/backups';
  }

  return path.join(input.backendRoot ?? DEFAULT_BACKEND_ROOT, 'backups');
}
