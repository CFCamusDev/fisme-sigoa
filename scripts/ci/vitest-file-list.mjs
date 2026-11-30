import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FILE_LIST_ENV = 'SIGOA_VITEST_FILE_LIST';
export const MAX_COMMAND_LENGTH = 6000;

const activeTempFiles = new Set();
let exitHandlersRegistered = false;
let cleanupListeners = null;

function toPosix(value) {
  return String(value ?? '').replace(/\\/g, '/');
}

function normalizeDir(value) {
  return path.posix.normalize(toPosix(value)).replace(/\/$/, '');
}

function cleanupAllActiveFiles() {
  for (const filePath of Array.from(activeTempFiles)) {
    try {
      fs.rmSync(filePath, { force: true });
    } catch {
      // Ignora errores al limpiar en salida del proceso
    }
    activeTempFiles.delete(filePath);
  }
}

function ensureExitHandlers() {
  if (exitHandlersRegistered) return;
  exitHandlersRegistered = true;

  const onExit = () => cleanupAllActiveFiles();
  const onSigInt = () => {
    cleanupAllActiveFiles();
    process.exitCode = 130;
  };
  const onSigTerm = () => {
    cleanupAllActiveFiles();
    process.exitCode = 143;
  };

  process.on('exit', onExit);
  process.on('SIGINT', onSigInt);
  process.on('SIGTERM', onSigTerm);
  cleanupListeners = { onExit, onSigInt, onSigTerm };
}

/**
 * Reinicia los archivos activos y listeners de salida (solo para pruebas unitarias).
 */
export function resetFileListExitHandlersForTests() {
  cleanupAllActiveFiles();
  if (cleanupListeners) {
    process.off('exit', cleanupListeners.onExit);
    process.off('SIGINT', cleanupListeners.onSigInt);
    process.off('SIGTERM', cleanupListeners.onSigTerm);
    cleanupListeners = null;
  }
  exitHandlersRegistered = false;
}

/**
 * Normaliza la lista de entradas por paquete para validar y escribir el archivo temporal.
 * @param {{
 *   files?: string[],
 *   coverageInclude?: string[],
 *   packageDir?: string,
 *   packages?: Record<string, { files?: string[], coverageInclude?: string[] }>,
 *   root?: string,
 *   cwd?: string,
 * }} options
 */
export function writeFileList(options = {}) {
  const root = options.root ?? process.cwd();
  const packagesPayload = {};

  if (options.packages && typeof options.packages === 'object') {
    for (const [pkgDir, entry] of Object.entries(options.packages)) {
      const normalizedPkg = normalizeDir(path.isAbsolute(pkgDir) ? pkgDir : path.resolve(root, pkgDir));
      packagesPayload[normalizedPkg] = {
        files: Array.isArray(entry.files) ? entry.files.map(toPosix) : undefined,
        coverageInclude: Array.isArray(entry.coverageInclude)
          ? entry.coverageInclude.map(toPosix)
          : undefined,
      };
    }
  } else {
    const baseDir = options.cwd
      ? normalizeDir(options.cwd)
      : options.packageDir
        ? normalizeDir(path.resolve(root, options.packageDir))
        : normalizeDir(process.cwd());
    packagesPayload[baseDir] = {
      files: Array.isArray(options.files) ? options.files.map(toPosix) : undefined,
      coverageInclude: Array.isArray(options.coverageInclude)
        ? options.coverageInclude.map(toPosix)
        : undefined,
    };
  }

  for (const [pkgDir, entry] of Object.entries(packagesPayload)) {
    if (!entry.files) continue;
    for (const relFile of entry.files) {
      const absFile = path.resolve(pkgDir, relFile);
      if (!fs.existsSync(absFile)) {
        throw new Error(`El archivo de prueba listado no existe: ${relFile} (${absFile})`);
      }
    }
  }

  const singleEntries = Object.entries(packagesPayload);
  const firstEntry = singleEntries.length === 1 ? singleEntries[0][1] : null;
  const payload = {
    files: firstEntry?.files,
    coverageInclude: firstEntry?.coverageInclude,
    packages: packagesPayload,
  };

  ensureExitHandlers();

  const uniqueName = `sigoa-vitest-${process.pid}-${crypto.randomBytes(6).toString('hex')}.json`;
  const filePath = path.join(os.tmpdir(), uniqueName);
  fs.writeFileSync(filePath, JSON.stringify(payload), { encoding: 'utf8', flag: 'wx' });
  activeTempFiles.add(filePath);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    activeTempFiles.delete(filePath);
    try {
      fs.rmSync(filePath, { force: true });
    } catch {
      // Idempotente
    }
  };

  return {
    path: filePath,
    env: { [FILE_LIST_ENV]: filePath },
    cleanup,
  };
}

/**
 * Lee el archivo JSON apuntado por `SIGOA_VITEST_FILE_LIST`.
 * @param {NodeJS.ProcessEnv} [env]
 */
export function readFileList(env = process.env) {
  const filePath = env?.[FILE_LIST_ENV];
  if (!filePath || typeof filePath !== 'string') return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function resolvePackageEntry(data, cwd) {
  if (!data || typeof data !== 'object') return null;
  if (data.packages && typeof data.packages === 'object') {
    const normalizedCwd = normalizeDir(cwd);
    if (data.packages[normalizedCwd]) {
      return data.packages[normalizedCwd];
    }
    const keys = Object.keys(data.packages);
    if (keys.length > 0) {
      return null;
    }
  }
  return {
    files: Array.isArray(data.files) ? data.files : undefined,
    coverageInclude: Array.isArray(data.coverageInclude) ? data.coverageInclude : undefined,
  };
}

function expandGlobs(patterns, cwd) {
  const result = new Set();
  for (const pattern of patterns) {
    if (!pattern) continue;
    const matches = fs.globSync(pattern, { cwd });
    for (const match of matches) {
      result.add(toPosix(match));
    }
  }
  return result;
}

/**
 * Intersecta `defaultInclude` con la lista en `SIGOA_VITEST_FILE_LIST` para el proyecto actual.
 * Sin la variable, devuelve `defaultInclude` intacto.
 * @param {string[]} defaultInclude
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv, exclude?: string[] }} [options]
 * @returns {string[]}
 */
export function narrowInclude(defaultInclude, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const data = readFileList(env);
  if (!data) return defaultInclude;

  const entry = resolvePackageEntry(data, cwd);
  if (!entry || !Array.isArray(entry.files)) return defaultInclude;

  const allowed = expandGlobs(defaultInclude, cwd);
  if (Array.isArray(options.exclude) && options.exclude.length > 0) {
    const excluded = expandGlobs(options.exclude, cwd);
    for (const item of excluded) {
      allowed.delete(item);
    }
  }

  const narrowed = [];
  const seen = new Set();
  for (const rawFile of entry.files) {
    const rel = toPosix(rawFile);
    if (allowed.has(rel) && !seen.has(rel)) {
      seen.add(rel);
      narrowed.push(rel);
    }
  }
  return narrowed;
}

/**
 * Reemplaza `coverage.include` si `SIGOA_VITEST_FILE_LIST` define `coverageInclude`.
 * @param {string[]} defaultInclude
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv }} [options]
 * @returns {string[]}
 */
export function narrowCoverageInclude(defaultInclude, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const data = readFileList(env);
  if (!data) return defaultInclude;

  const entry = resolvePackageEntry(data, cwd);
  if (!entry || !Array.isArray(entry.coverageInclude) || entry.coverageInclude.length === 0) {
    return defaultInclude;
  }
  return entry.coverageInclude.map(toPosix);
}

/**
 * Comprueba que todos los archivos de la lista pertenezcan al menos a un proyecto de Vitest.
 * @param {string[]} files
 * @param {Array<{ name: string, include: string[], exclude?: string[] }>} projects
 * @param {{ cwd?: string }} [options]
 */
export function assertListCoverage(files, projects, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const covered = new Set();

  for (const project of projects) {
    const included = expandGlobs(project.include ?? [], cwd);
    const excluded =
      Array.isArray(project.exclude) && project.exclude.length > 0
        ? expandGlobs(project.exclude, cwd)
        : new Set();
    for (const file of included) {
      if (!excluded.has(file)) {
        covered.add(file);
      }
    }
  }

  const missing = [];
  for (const rawFile of files) {
    const rel = toPosix(rawFile);
    if (!covered.has(rel)) {
      missing.push(rel);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Archivo(s) de prueba fuera de los proyectos configurados de Vitest: ${missing.join(', ')}`,
    );
  }
}
