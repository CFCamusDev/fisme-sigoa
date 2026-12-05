import { createRequire } from 'node:module';
import path from 'node:path';

export const POSTGRES_TEST_START_HINT = 'docker compose --profile test up -d postgres-test';

/**
 * Resuelve la URL del servidor PostgreSQL de pruebas.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function resolveTestDatabaseUrl(env = process.env) {
  return (
    env.TEST_DATABASE_URL ||
    env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5434/sigoa_test?schema=public'
  );
}

/**
 * Evalúa el estado reportado por el servidor PostgreSQL de pruebas.
 * @param {{ reachable: boolean, fsync?: string, error?: string }} input
 * @returns {{ reachable: boolean, fsync: string, hint?: string, warning?: string }}
 */
export function evaluateTestPostgresStatus({ reachable, fsync, error }) {
  if (!reachable) {
    const detail = error ? ` (${error})` : '';
    return {
      reachable: false,
      fsync: 'unknown',
      hint: POSTGRES_TEST_START_HINT,
      warning: `El servidor PostgreSQL de pruebas no responde${detail}. Inicia el servicio con: ${POSTGRES_TEST_START_HINT}`,
    };
  }

  const normalizedFsync = typeof fsync === 'string' && fsync.trim() ? fsync.trim().toLowerCase() : 'unknown';
  if (normalizedFsync === 'on') {
    return {
      reachable: true,
      fsync: 'on',
      hint: POSTGRES_TEST_START_HINT,
      warning: `Aviso: fsync=on en el servidor de pruebas ralentiza la integración. Usa postgres-test (${POSTGRES_TEST_START_HINT}).`,
    };
  }

  return {
    reachable: true,
    fsync: normalizedFsync,
  };
}

/**
 * Consulta `SHOW fsync` en el servidor PostgreSQL de pruebas.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {{ openClient?: (connectionString: string) => Promise<{ query: (sql: string) => Promise<{ rows: Array<Record<string, unknown>> }>, end: () => Promise<void> }> }} [options]
 * @returns {Promise<{ reachable: boolean, fsync: string, hint?: string, warning?: string }>}
 */
export async function probeTestPostgres(env = process.env, options = {}) {
  const baseUrl = resolveTestDatabaseUrl(env);
  let adminUrl;
  try {
    const parsed = new URL(baseUrl);
    parsed.pathname = '/postgres';
    adminUrl = parsed.toString();
  } catch (cause) {
    return evaluateTestPostgresStatus({
      reachable: false,
      error: cause instanceof Error ? cause.message : String(cause),
    });
  }

  const defaultOpenClient = async (connectionString) => {
    const require = createRequire(path.resolve('apps', 'backend', 'package.json'));
    const pg = require('pg');
    const client = new pg.Client({ connectionString, connectionTimeoutMillis: 2500 });
    await client.connect();
    return client;
  };

  const openClient = options.openClient ?? defaultOpenClient;
  let client;
  try {
    client = await openClient(adminUrl);
    const res = await client.query('SHOW fsync');
    const fsync = res?.rows?.[0]?.fsync;
    return evaluateTestPostgresStatus({ reachable: true, fsync: typeof fsync === 'string' ? fsync : undefined });
  } catch (cause) {
    return evaluateTestPostgresStatus({
      reachable: false,
      error: cause instanceof Error ? cause.message : String(cause),
    });
  } finally {
    if (client && typeof client.end === 'function') {
      await client.end().catch(() => {});
    }
  }
}
