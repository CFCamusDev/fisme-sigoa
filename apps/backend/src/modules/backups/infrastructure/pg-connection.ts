import { BackupRunFailedError } from '../domain/errors/backup-errors.js';

export interface PgConnectionEnvironment {
  readonly PGHOST: string;
  readonly PGPORT: string;
  readonly PGUSER: string;
  readonly PGPASSWORD: string;
  readonly PGDATABASE: string;
}

/**
 * Convierte `DATABASE_URL` en las variables `PG*` que entiende `pg_dump`. La contraseña viaja por
 * el entorno del proceso hijo, nunca en los argumentos (visibles con `ps`); `?schema=` de Prisma
 * lo ignora libpq, por eso se descarta.
 */
export function buildPgConnectionEnvironment(databaseUrl: string): PgConnectionEnvironment {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch (error) {
    throw new BackupRunFailedError('DUMP_FAILED', { cause: error });
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new BackupRunFailedError('DUMP_FAILED');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!url.hostname || !database) {
    throw new BackupRunFailedError('DUMP_FAILED');
  }
  return {
    PGHOST: url.hostname.replace(/^\[|\]$/g, ''),
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: database,
  };
}
