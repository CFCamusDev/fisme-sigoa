import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function hashFiles(root, relFiles) {
  const hash = crypto.createHash('sha256');
  for (const rel of [...relFiles].sort()) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    hash.update(rel.replace(/\\/g, '/'));
    hash.update('\0');
    hash.update(fs.readFileSync(abs));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function walkFiles(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...walkFiles(path.join(dir, entry.name), rel));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results;
}

/**
 * Calcula el hash de `schema.prisma` y `apps/backend/prisma/migrations/**`.
 * @param {string} root
 */
export function computePrismaMigrationsHash(root) {
  const migrations = walkFiles(
    path.join(root, 'apps', 'backend', 'prisma', 'migrations'),
    'apps/backend/prisma/migrations',
  );
  return hashFiles(root, ['apps/backend/prisma/schema.prisma', ...migrations]);
}

/**
 * Decide si se omite la migración doble (`disposable-db`) en modo `local`.
 */
export function shouldSkipDisposableMigration({
  mode,
  isCi = false,
  isClean = false,
  templatePreparedHash = null,
  currentPrismaHash = null,
}) {
  if (mode !== 'local' || isCi || isClean) {
    return { skip: false, reason: null };
  }
  if (!templatePreparedHash || !currentPrismaHash || templatePreparedHash !== currentPrismaHash) {
    return { skip: false, reason: null };
  }
  return {
    skip: true,
    reason: `Plantilla migrada en esta ejecución con el mismo hash de Prisma (${currentPrismaHash.slice(0, 8)}).`,
  };
}
