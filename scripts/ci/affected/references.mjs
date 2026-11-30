import path from 'node:path';
import { toPosixPath } from './graph.mjs';
import { classifyTestFile } from './rules.mjs';

const PREV_INVALID_REGEX = /[a-zA-Z0-9_-]/;
const NEXT_INVALID_REGEX = /[a-zA-Z0-9_.-]/;
const PATH_BOUNDARY_REGEX = /[\s'"`()[\]{},:;]/;

function isInsideOrEqual(target, candidate) {
  if (!candidate || candidate === '.' || candidate.startsWith('..')) return false;
  return target === candidate || target.startsWith(`${candidate}/`);
}

function extractPathTokenEndingAt(text, endIdx) {
  let start = endIdx;
  while (start > 0 && !PATH_BOUNDARY_REGEX.test(text[start - 1])) {
    start -= 1;
  }
  return text
    .slice(start, endIdx)
    .replace(/^(?:\.\.?\/)+/, '')
    .replace(/^\/+/, '');
}

/**
 * Determina si un literal extraído de `testFile` referencia al archivo `changedFile`.
 * Reglas:
 * (a) resuelto contra la carpeta de la prueba o la raíz es la ruta del archivo o una carpeta suya;
 * (b) es exactamente el nombre base del archivo;
 * (c) lo contiene como token completo (sin alfanumérico/`_`/`-` antes, ni ruta de otra carpeta).
 * @param {string} rawLiteral
 * @param {string} testFile
 * @param {string} changedFile
 * @returns {boolean}
 */
export function literalMatchesFile(rawLiteral, testFile, changedFile) {
  if (!rawLiteral) return false;
  const lit = String(rawLiteral).replace(/\\/g, '/').trim();
  if (!lit) return false;

  const target = toPosixPath(changedFile);
  const targetBase = path.posix.basename(target);
  if (!targetBase) return false;

  if (lit === targetBase || lit === target) {
    return true;
  }

  if (lit.includes('/') || lit.startsWith('.')) {
    const testDir = path.posix.dirname(toPosixPath(testFile));
    const fromTest = toPosixPath(path.posix.join(testDir, lit));
    if (isInsideOrEqual(target, fromTest)) {
      return true;
    }

    const fromRoot = toPosixPath(lit);
    if (isInsideOrEqual(target, fromRoot)) {
      return true;
    }
  }

  let searchFrom = 0;
  while (searchFrom <= lit.length - targetBase.length) {
    const idx = lit.indexOf(targetBase, searchFrom);
    if (idx === -1) break;
    searchFrom = idx + 1;

    const prev = idx > 0 ? lit[idx - 1] : '';
    const next = idx + targetBase.length < lit.length ? lit[idx + targetBase.length] : '';
    if (prev && PREV_INVALID_REGEX.test(prev)) continue;
    if (next && NEXT_INVALID_REGEX.test(next)) continue;

    if (prev === '/') {
      const tokenPath = extractPathTokenEndingAt(lit, idx + targetBase.length);
      if (tokenPath && target !== tokenPath && !target.endsWith(`/${tokenPath}`)) {
        continue;
      }
    }

    return true;
  }

  return false;
}

/**
 * Busca todas las pruebas del grafo que referencian por texto a `changedFile`.
 * @param {string} changedFile
 * @param {{ nodes: Set<string>, literals?: Map<string, string[]> }} graph
 * @param {Record<string, any>} rules
 * @returns {Array<{ testFile: string, category: string, matchedLiteral: string }>}
 */
export function findTextReferenceMatches(changedFile, graph, rules) {
  const matches = [];
  if (!graph?.literals) return matches;

  for (const node of graph.nodes) {
    const category = classifyTestFile(node, rules);
    if (!category || category === 'e2e') continue;

    const lits = graph.literals.get(node) ?? [];
    for (const lit of lits) {
      if (literalMatchesFile(lit, node, changedFile)) {
        matches.push({ testFile: node, category, matchedLiteral: lit });
        break;
      }
    }
  }

  return matches.sort((a, b) => a.testFile.localeCompare(b.testFile));
}
