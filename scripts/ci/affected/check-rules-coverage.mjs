#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toPosixPath } from './graph.mjs';
import { classifyFile, loadRules } from './rules.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/**
 * Sugiere la sección de `scripts/ci/affected/rules.json` que corresponde agregar para un archivo.
 * @param {string} filePath
 * @returns {string}
 */
export function suggestMissingRule(filePath) {
  const rel = toPosixPath(filePath);
  const base = path.posix.basename(rel);

  if (/^\.env/i.test(base) || rel.includes('test-fixtures/') || base === 'openapi.json') {
    return 'Agregar en scripts/ci/affected/rules.json -> referenceData';
  }
  if (/\.(test|spec)\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i.test(base)) {
    return 'Agregar en scripts/ci/affected/rules.json -> testPatterns (y knownCodePatterns/SCAN_ROOTS si aplica)';
  }
  if (/Dockerfile|docker-compose|\.dockerignore|nginx\.conf|security-headers\.conf/i.test(base) || rel.startsWith('deploy/')) {
    return 'Agregar en scripts/ci/affected/rules.json -> scopes.deploy';
  }
  if (/eslint|prettier|commitlint|editorconfig|dependency-cruiser/i.test(base)) {
    return 'Agregar en scripts/ci/affected/rules.json -> scopes.static';
  }
  if (rel.startsWith('apps/frontend/')) {
    return 'Agregar en scripts/ci/affected/rules.json -> scopes.frontend o knownCodePatterns';
  }
  return 'Agregar en scripts/ci/affected/rules.json (inertPatterns, scopes, referenceData, knownCodePatterns o globalTriggers)';
}

/**
 * Devuelve los archivos sin clasificar junto con la regla sugerida que falta.
 * @param {string[]} files
 * @param {ReturnType<typeof loadRules>} [rules]
 * @returns {Array<{ file: string, suggestion: string }>}
 */
export function findUnclassifiedFiles(files, rules = loadRules()) {
  const missing = [];
  for (const raw of files ?? []) {
    const rel = toPosixPath(raw);
    if (!rel) continue;
    const classification = classifyFile(rel, rules);
    if (classification.kind === 'unknown') {
      missing.push({
        file: rel,
        suggestion: suggestMissingRule(rel),
      });
    }
  }
  return missing.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Lista los archivos versionados en Git mediante `git ls-files -z`.
 * @param {{ root?: string, exec?: typeof execFileSync }} [options]
 * @returns {string[]}
 */
export function collectTrackedFiles(options = {}) {
  const root = options.root ?? repoRoot;
  const execFn = options.exec ?? execFileSync;
  const raw = execFn('git', ['-c', 'core.quotepath=false', 'ls-files', '-z'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 50 * 1024 * 1024,
  });
  return raw.split('\0').map((f) => toPosixPath(f)).filter(Boolean);
}

/**
 * Ejecuta la comprobación de cobertura de reglas sobre una lista de archivos o `git ls-files`.
 * @param {{ files?: string[], rules?: ReturnType<typeof loadRules>, root?: string, exec?: typeof execFileSync }} [options]
 * @returns {{ ok: boolean, totalFiles: number, unclassified: Array<{ file: string, suggestion: string }> }}
 */
export function runCoverageCheck(options = {}) {
  const rules = options.rules ?? loadRules();
  const files = options.files ?? collectTrackedFiles({ root: options.root, exec: options.exec });
  const unclassified = findUnclassifiedFiles(files, rules);
  return {
    ok: unclassified.length === 0,
    totalFiles: files.length,
    unclassified,
  };
}

function main() {
  const result = runCoverageCheck();
  if (result.ok) {
    console.log(
      `[rules-coverage] OK: todos los ${result.totalFiles} archivos versionados están clasificados.`,
    );
    return;
  }

  console.error(
    `[rules-coverage] ERROR: ${result.unclassified.length} archivo(s) sin regla de clasificación (de ${result.totalFiles}):`,
  );
  for (const item of result.unclassified) {
    console.error(`  - ${item.file} -> ${item.suggestion}`);
  }
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
