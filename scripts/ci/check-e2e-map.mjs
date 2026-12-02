import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '../..');

const ALLOWED_SPEC_KEYS = new Set(['features', 'routes', 'modules', 'transversal']);

/**
 * Normaliza una ruta del repositorio a separadores POSIX (`/`), sin depender de la plataforma anfitriona.
 * @param {string} value
 * @returns {string}
 */
export function normalizeRepoPath(value) {
  return String(value ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

function listDirectories(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function listSpecs(e2eDir) {
  if (!fs.existsSync(e2eDir)) return [];
  return fs
    .readdirSync(e2eDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.spec.ts'))
    .map((entry) => entry.name)
    .sort();
}

function listRoutes(routesDir, base = '') {
  if (!fs.existsSync(routesDir)) return [];
  const results = [];
  for (const entry of fs
    .readdirSync(routesDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...listRoutes(path.join(routesDir, entry.name), rel));
    } else if (entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) {
      results.push(normalizeRepoPath(rel.replace(/\.tsx$/, '')));
    }
  }
  return results;
}

/**
 * Recolecta el inventario real del repositorio y carga `apps/frontend/e2e/spec-map.json`.
 * @param {string} [repoRoot]
 */
export function collectRepoInventory(repoRoot = DEFAULT_ROOT) {
  const mapPath = path.join(repoRoot, 'apps', 'frontend', 'e2e', 'spec-map.json');
  const map = fs.existsSync(mapPath) ? JSON.parse(fs.readFileSync(mapPath, 'utf8')) : null;
  return {
    map,
    actualSpecs: listSpecs(path.join(repoRoot, 'apps', 'frontend', 'e2e')),
    actualFeatures: listDirectories(path.join(repoRoot, 'apps', 'frontend', 'src', 'features')),
    actualRoutes: listRoutes(path.join(repoRoot, 'apps', 'frontend', 'src', 'routes')),
    actualModules: listDirectories(path.join(repoRoot, 'apps', 'backend', 'src', 'modules')),
  };
}

function validateCategory({
  label,
  actualItems,
  mappedItems,
  sinE2eItems,
  normalizeFn = (x) => String(x),
  errors,
}) {
  const actualSet = new Set(actualItems.map(normalizeFn));
  const mappedSet = new Set(mappedItems.map(normalizeFn));
  const sinE2eEntries = Object.entries(sinE2eItems ?? {});
  const sinE2eSet = new Set();

  for (const [rawKey, reason] of sinE2eEntries) {
    const key = normalizeFn(rawKey);
    if (!actualSet.has(key)) {
      errors.push(`Entrada huérfana en sinE2E.${label}: "${key}" no existe en el repositorio.`);
    }
    if (typeof reason !== 'string' || reason.trim().length === 0) {
      errors.push(`Motivo vacío en sinE2E.${label}["${key}"].`);
    }
    if (mappedSet.has(key)) {
      errors.push(`"${key}" está en sinE2E.${label} pero también aparece mapeado en specs.`);
    }
    sinE2eSet.add(key);
  }

  for (const item of mappedSet) {
    if (!actualSet.has(item)) {
      errors.push(`Entrada huérfana en specs (${label}): "${item}" no existe en el repositorio.`);
    }
  }

  for (const actual of actualSet) {
    if (!mappedSet.has(actual) && !sinE2eSet.has(actual)) {
      errors.push(
        `${label} "${actual}" no está asociado a ningún spec ni declarado en sinE2E.${label}.`,
      );
    }
  }
}

/**
 * Valida la integridad y completitud de `spec-map.json` frente al inventario real.
 * @param {{
 *   map: unknown,
 *   actualSpecs: string[],
 *   actualFeatures: string[],
 *   actualRoutes: string[],
 *   actualModules: string[]
 * }} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateE2eMap(input) {
  const errors = [];
  const { map, actualSpecs = [], actualFeatures = [], actualRoutes = [], actualModules = [] } =
    input ?? {};

  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    return { ok: false, errors: ['spec-map.json no existe o no es un objeto JSON válido.'] };
  }
  if (map.version !== 1) {
    errors.push(`Versión de spec-map.json no soportada: ${String(map.version)} (esperada: 1).`);
  }
  if (!map.specs || typeof map.specs !== 'object' || Array.isArray(map.specs)) {
    errors.push('Falta el objeto "specs" en spec-map.json.');
  }
  if (!map.sinE2E || typeof map.sinE2E !== 'object' || Array.isArray(map.sinE2E)) {
    errors.push('Falta el objeto "sinE2E" en spec-map.json.');
  }
  if (errors.length > 0) return { ok: false, errors };

  const actualSpecSet = new Set(actualSpecs);
  const mappedFeatures = [];
  const mappedRoutes = [];
  const mappedModules = [];

  for (const [specName, entry] of Object.entries(map.specs)) {
    if (!actualSpecSet.has(specName)) {
      errors.push(`Spec inexistente en spec-map.json: "${specName}".`);
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`Entrada inválida para spec "${specName}".`);
      continue;
    }
    for (const key of Object.keys(entry)) {
      if (!ALLOWED_SPEC_KEYS.has(key)) {
        errors.push(`Campo desconocido "${key}" en spec "${specName}".`);
      }
    }
    if (typeof entry.transversal !== 'boolean') {
      errors.push(`El campo "transversal" debe ser booleano en spec "${specName}".`);
    }
    for (const [field, bucket] of [
      ['features', mappedFeatures],
      ['routes', mappedRoutes],
      ['modules', mappedModules],
    ]) {
      if (!Array.isArray(entry[field])) {
        errors.push(`El campo "${field}" debe ser un arreglo en spec "${specName}".`);
      } else {
        for (const v of entry[field]) {
          bucket.push(field === 'routes' ? normalizeRepoPath(v) : String(v));
        }
      }
    }
  }

  for (const actualSpec of actualSpecs) {
    if (!Object.hasOwn(map.specs, actualSpec)) {
      errors.push(`Spec E2E sin entrada en spec-map.json: "${actualSpec}".`);
    }
  }

  validateCategory({
    label: 'features',
    actualItems: actualFeatures,
    mappedItems: mappedFeatures,
    sinE2eItems: map.sinE2E.features,
    errors,
  });
  validateCategory({
    label: 'routes',
    actualItems: actualRoutes,
    mappedItems: mappedRoutes,
    sinE2eItems: map.sinE2E.routes,
    normalizeFn: normalizeRepoPath,
    errors,
  });
  validateCategory({
    label: 'modules',
    actualItems: actualModules,
    mappedItems: mappedModules,
    sinE2eItems: map.sinE2E.modules,
    errors,
  });

  return { ok: errors.length === 0, errors };
}

export function main(repoRoot = DEFAULT_ROOT) {
  const inventory = collectRepoInventory(repoRoot);
  const result = validateE2eMap(inventory);
  if (!result.ok) {
    console.error(`[check-e2e-map] FAILED (${result.errors.length} error(es)):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exitCode = 1;
    return result;
  }
  console.log(
    `[check-e2e-map] OK: ${inventory.actualSpecs.length} specs, ${inventory.actualFeatures.length} features, ${inventory.actualRoutes.length} rutas y ${inventory.actualModules.length} módulos validados.`,
  );
  return result;
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
