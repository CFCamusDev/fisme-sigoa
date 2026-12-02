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

/**
 * Calcula el hash de entradas para `build:shared` (`packages/shared/src/**`, `package.json`, `tsconfig*.json`).
 * @param {string} root
 */
export function computeSharedInputHash(root) {
  const srcFiles = walkFiles(path.join(root, 'packages', 'shared', 'src'), 'packages/shared/src');
  const pkgFiles = [];
  for (const name of ['package.json', 'tsconfig.json', 'tsconfig.build.json']) {
    if (fs.existsSync(path.join(root, 'packages', 'shared', name))) {
      pkgFiles.push(`packages/shared/${name}`);
    }
  }
  return hashFiles(root, [...srcFiles, ...pkgFiles]);
}

/**
 * Calcula el hash de entradas para `db:generate` (`schema.prisma`, `prisma.config.ts` y `apps/backend/package.json`).
 * @param {string} root
 */
export function computePrismaGenerateHash(root) {
  return hashFiles(root, [
    'apps/backend/prisma/schema.prisma',
    'apps/backend/prisma.config.ts',
    'apps/backend/package.json',
  ]);
}

/**
 * Planifica la preparación del workspace (`build:shared` y `db:generate`) con caché por hash en `local` y `gate`.
 */
export function planWorkspacePreparation({
  root,
  mode,
  isCi = false,
  isClean = false,
  cachePath = path.join(root, 'node_modules', '.cache', 'sigoa-verify', 'prep.json'),
}) {
  const sharedHash = computeSharedInputHash(root);
  const prismaHash = computePrismaGenerateHash(root);
  const canUseCache = (mode === 'local' || mode === 'gate') && !isCi && !isClean;

  const writeCache = () => {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(
      cachePath,
      `${JSON.stringify({ sharedHash, prismaHash, updatedAt: new Date().toISOString() }, null, 2)}\n`,
      'utf8',
    );
  };

  if (!canUseCache) {
    return {
      skipAll: false,
      command: 'pnpm build:shared && pnpm db:generate',
      reason: null,
      sharedHash,
      prismaHash,
      writeCache,
    };
  }

  let cached = {};
  if (fs.existsSync(cachePath)) {
    try {
      cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    } catch {
      cached = {};
    }
  }

  const sharedDistExists = fs.existsSync(path.join(root, 'packages', 'shared', 'dist'));
  const prismaClientExists = fs.existsSync(
    path.join(root, 'apps', 'backend', 'src', 'shared', 'prisma', 'generated', 'client.ts'),
  );

  const skipShared = Boolean(sharedDistExists && cached.sharedHash && cached.sharedHash === sharedHash);
  const skipPrisma = Boolean(prismaClientExists && cached.prismaHash && cached.prismaHash === prismaHash);

  if (skipShared && skipPrisma) {
    return {
      skipAll: true,
      command: null,
      reason: `Preparación omitida por caché (shared ${sharedHash.slice(0, 8)}, prisma ${prismaHash.slice(0, 8)}).`,
      sharedHash,
      prismaHash,
      writeCache,
    };
  }

  const cmds = [];
  const reasons = [];
  if (!skipShared) cmds.push('pnpm build:shared');
  else reasons.push('build:shared en caché');
  if (!skipPrisma) cmds.push('pnpm db:generate');
  else reasons.push('db:generate en caché');

  return {
    skipAll: false,
    command: cmds.join(' && '),
    reason: reasons.length > 0 ? reasons.join(', ') : null,
    sharedHash,
    prismaHash,
    writeCache,
  };
}
