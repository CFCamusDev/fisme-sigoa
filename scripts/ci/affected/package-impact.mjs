import { matchesAnyGlob } from './rules.mjs';

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function parseJsonSafe(raw, fallbackNull = false) {
  if (raw === null || raw === undefined) {
    return fallbackNull ? { ok: true, value: {} } : { ok: false, error: 'Archivo ausente' };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return { ok: false, error: 'El manifiesto no es un objeto JSON' };
    }
    return { ok: true, value: parsed };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Analiza las diferencias entre versión base y cabecera de un `package.json`.
 * @param {string | null} baseText
 * @param {string | null} headText
 * @param {string} filePath
 * @param {Record<string, any>} packageRules
 */
export function analyzePackageManifestDiff(baseText, headText, filePath, packageRules = {}) {
  const baseParsed = parseJsonSafe(baseText, true);
  if (!baseParsed.ok) {
    return {
      mode: 'all',
      code: 'base-tool',
      file: filePath,
      detail: `No se pudo parsear la versión base de ${filePath}: ${baseParsed.error}`,
    };
  }

  const headParsed = parseJsonSafe(headText, false);
  if (!headParsed.ok) {
    return {
      mode: 'all',
      code: 'base-tool',
      file: filePath,
      detail: `JSON inválido en ${filePath}: ${headParsed.error}`,
    };
  }

  const baseJson = baseParsed.value;
  const headJson = headParsed.value;
  const baseTools = packageRules.baseTools ?? [];
  const inertFields = new Set(packageRules.inertFields ?? []);
  const staticPnpmSubfields = new Set(packageRules.staticPnpmSubfields ?? []);

  const changedDependencies = new Set();
  let staticFull = false;

  const allKeys = new Set([...Object.keys(baseJson), ...Object.keys(headJson)]);
  for (const key of allKeys) {
    if (stableEqual(baseJson[key], headJson[key])) continue;

    if (DEPENDENCY_FIELDS.includes(key)) {
      const baseDeps = isPlainObject(baseJson[key]) ? baseJson[key] : {};
      const headDeps = isPlainObject(headJson[key]) ? headJson[key] : {};
      const depNames = new Set([...Object.keys(baseDeps), ...Object.keys(headDeps)]);

      for (const dep of depNames) {
        if (baseDeps[dep] === headDeps[dep]) continue;
        if (matchesAnyGlob(dep, baseTools)) {
          return {
            mode: 'all',
            code: 'base-tool',
            file: filePath,
            detail: `Herramienta base modificada (${dep}) en ${filePath}`,
          };
        }
        changedDependencies.add(dep);
      }
      continue;
    }

    if (key === 'pnpm') {
      const basePnpm = isPlainObject(baseJson.pnpm) ? baseJson.pnpm : {};
      const headPnpm = isPlainObject(headJson.pnpm) ? headJson.pnpm : {};
      const subKeys = new Set([...Object.keys(basePnpm), ...Object.keys(headPnpm)]);
      for (const subKey of subKeys) {
        if (stableEqual(basePnpm[subKey], headPnpm[subKey])) continue;
        if (staticPnpmSubfields.has(subKey)) {
          staticFull = true;
          continue;
        }
        return {
          mode: 'all',
          code: 'base-tool',
          file: filePath,
          detail: `Campo global pnpm.${subKey} modificado en ${filePath}`,
        };
      }
      continue;
    }

    if (inertFields.has(key)) {
      continue;
    }

    return {
      mode: 'all',
      code: 'base-tool',
      file: filePath,
      detail: `Campo global '${key}' modificado en ${filePath}`,
    };
  }

  return {
    mode: 'affected',
    changedDependencies: Array.from(changedDependencies).sort(),
    staticFull,
  };
}

/**
 * Evalúa el impacto de todos los `package.json` modificados (y su relación con el lockfile).
 * @param {{
 *   packageFiles: string[],
 *   hasLockfile: boolean,
 *   contentReader?: { readBase: (f: string) => string | null, readHead: (f: string) => string | null } | null,
 *   rules: Record<string, any>,
 * }} params
 */
export function analyzePackageImpact({ packageFiles, hasLockfile, contentReader, rules }) {
  if (!contentReader) {
    return {
      mode: 'all',
      code: 'base-tool',
      file: packageFiles[0],
      detail: `Sin lector de contenido para analizar ${packageFiles[0]}`,
    };
  }

  const packageRules = rules.packageRules ?? {};
  const changes = [];
  let staticFull = false;

  for (const file of packageFiles) {
    let baseText = null;
    let headText = null;
    try {
      baseText = contentReader.readBase(file);
      headText = contentReader.readHead(file);
    } catch (error) {
      return {
        mode: 'all',
        code: 'base-tool',
        file,
        detail: `No se pudo leer ${file}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    const diffRes = analyzePackageManifestDiff(baseText, headText, file, packageRules);
    if (diffRes.mode === 'all') {
      return diffRes;
    }
    if (diffRes.staticFull) {
      staticFull = true;
    }
    for (const pkgName of diffRes.changedDependencies) {
      changes.push({ file, pkgName });
    }
  }

  if (hasLockfile && changes.length === 0) {
    const lockfile = packageRules.lockfile ?? 'pnpm-lock.yaml';
    return {
      mode: 'all',
      code: 'global-trigger',
      file: lockfile,
      detail: `Lockfile modificado sin cambios de dependencias en package.json (${lockfile})`,
    };
  }

  return {
    mode: 'affected',
    changedDependencies: changes,
    staticFull,
  };
}
