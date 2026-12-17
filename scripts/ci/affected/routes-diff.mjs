/**
 * Análisis del diff de `apps/backend/src/routes.ts` para reconocer un montaje aditivo (HU-094, CA3).
 *
 * Un montaje aditivo solo agrega, sin tocar ninguna línea existente:
 *   1. `import { … } from './modules/<m>/index.js'` de un módulo que `routes.ts` aún no importaba,
 *   2. opcionalmente `const <x> = create<M>Module({ … })` con argumentos simples, y
 *   3. `app.use('<ruta>', create<M>Router({ … }))` con argumentos simples (y `new <C>({ … })`).
 *
 * Regla segura por defecto: cualquier línea eliminada, modificada o que no encaje en esas formas
 * devuelve `additive: false` con la línea y el motivo, y el selector mantiene la regla actual.
 */

const IDENT = String.raw`[A-Za-z_]\w*`;
const VALUE_RE = new RegExp(String.raw`^${IDENT}(?:\??\.${IDENT})*$`);
const PROP_RE = new RegExp(String.raw`^${IDENT}(?:\s*:\s*${IDENT}(?:\??\.${IDENT})*)?$`);
const IMPORT_RE = /^import\s*\{([^{}]*)\}\s*from\s*'\.\/modules\/([a-z0-9-]+)\/index\.js';$/;
const MODULE_STMT_RE = new RegExp(
  String.raw`^const\s+(${IDENT})\s*=\s*(create\w+Module)\(\{([^{}]*)\}\);`,
);
const USE_STMT_RE = new RegExp(
  String.raw`^app\.use\(\s*'(\/[a-z0-9\-/]*)'\s*,\s*(create\w+Router)\(\{([\s\S]*)\}\)\s*,?\s*\);$`,
);
const CONTROLLER_RE = new RegExp(String.raw`new\s+(${IDENT})\(\{([^{}]*)\}\)`);
const BASE_USE_PATH_RE = /app\.use\(\s*'(\/[^']*)'/g;

function splitProps(text) {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function allPropsSimple(text) {
  return splitProps(text).every((part) => PROP_RE.test(part));
}

/**
 * Diferencia por líneas (LCS). Devuelve las líneas eliminadas y las agregadas con su posición.
 * @param {string} oldText
 * @param {string} newText
 * @returns {{ added: Array<{ index: number, text: string }>, removed: Array<{ index: number, text: string }>, newLines: string[] }}
 */
export function diffLines(oldText, newText) {
  const a = oldText.replace(/\r\n/g, '\n').split('\n');
  const b = newText.replace(/\r\n/g, '\n').split('\n');
  const n = a.length;
  const m = b.length;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const added = [];
  const removed = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      removed.push({ index: i, text: a[i] });
      i += 1;
    } else {
      added.push({ index: j, text: b[j] });
      j += 1;
    }
  }
  for (; i < n; i += 1) removed.push({ index: i, text: a[i] });
  for (; j < m; j += 1) added.push({ index: j, text: b[j] });
  return { added, removed, newLines: b };
}

/**
 * Todas las posiciones equivalentes de un bloque agregado. Un diff por líneas no distingue entre
 * agregar «A B» antes de «A» o después: se desliza el bloque hacia arriba y hacia abajo mientras
 * el resultado sea el mismo texto.
 */
function slidePositions(lines, first, last) {
  const positions = [{ first, last }];
  let up = { first, last };
  while (up.first > 0 && lines[up.first - 1] === lines[up.last]) {
    up = { first: up.first - 1, last: up.last - 1 };
    positions.push(up);
  }
  let down = { first, last };
  while (down.last + 1 < lines.length && lines[down.first] === lines[down.last + 1]) {
    down = { first: down.first + 1, last: down.last + 1 };
    positions.push(down);
  }
  return positions;
}

function trimBlank(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') start += 1;
  while (end > start && lines[end - 1].trim() === '') end -= 1;
  return { start, text: lines.slice(start, end).join('\n').trim() };
}

/**
 * Agrupa las líneas agregadas contiguas en bloques. Cada bloque trae sus textos candidatos
 * (una por posición equivalente), sin líneas en blanco en los bordes.
 */
function groupHunks(added, newLines) {
  const runs = [];
  let current = null;
  for (const line of added) {
    if (current && line.index === current.last + 1) {
      current.last = line.index;
    } else {
      current = { first: line.index, last: line.index };
      runs.push(current);
    }
  }
  return runs
    .map((run) => {
      const candidates = slidePositions(newLines, run.first, run.last).map(({ first, last }) => {
        const { start, text } = trimBlank(newLines.slice(first, last + 1));
        return { index: first + start, text };
      });
      return { index: candidates[0].index, text: candidates[0].text, candidates };
    })
    .filter((hunk) => hunk.candidates.some((candidate) => candidate.text !== ''));
}

const reject = (reason, line) => ({
  additive: false,
  reason,
  ...(line === undefined ? {} : { line }),
});

function describeLine(index, text) {
  return `línea ${index + 1}: ${text.trim().slice(0, 80)}`;
}

/**
 * @param {{ baseText: string | null, headText: string | null, moduleExists?: (moduleDir: string) => boolean }} input
 * @returns {{ additive: true, moduleDir: string, route: string, imported: string[] } | { additive: false, reason: string, line?: string }}
 */
export function analyzeAdditiveRoutesMount({ baseText, headText, moduleExists = () => true }) {
  if (typeof baseText !== 'string' || typeof headText !== 'string') {
    return reject('no se pudo leer routes.ts en la base o en el árbol de trabajo');
  }
  const { added, removed, newLines } = diffLines(baseText, headText);
  if (removed.length > 0) {
    const first = removed[0];
    return reject(
      'se eliminó o modificó una línea existente',
      describeLine(first.index, first.text),
    );
  }
  if (added.length === 0) {
    return reject('no hay líneas agregadas que reconocer');
  }
  const hunks = groupHunks(added, newLines);
  if (hunks.length !== 2) {
    return reject(
      `se esperaban 2 bloques agregados (import y montaje) y hay ${hunks.length}`,
      describeLine(hunks[0]?.index ?? 0, hunks[0]?.text ?? ''),
    );
  }

  const [importHunk, mountHunk] = hunks;
  let importMatch = null;
  let importPosition = importHunk;
  for (const candidate of importHunk.candidates) {
    importMatch = IMPORT_RE.exec(candidate.text.replace(/\s+/g, ' '));
    if (importMatch) {
      importPosition = candidate;
      break;
    }
  }
  if (!importMatch) {
    return reject(
      'el primer bloque no es un import de ./modules/<m>/index.js',
      describeLine(importHunk.index, importHunk.text.split('\n')[0]),
    );
  }
  const moduleDir = importMatch[2];
  const imported = splitProps(importMatch[1]).map((part) => part.replace(/^type\s+/, ''));
  if (imported.length === 0 || !imported.every((name) => new RegExp(`^${IDENT}$`).test(name))) {
    return reject(
      'el import trae nombres no reconocidos',
      describeLine(importPosition.index, importPosition.text),
    );
  }
  if (baseText.includes(`'./modules/${moduleDir}/index.js'`)) {
    return reject(
      `routes.ts ya importaba el módulo ${moduleDir}`,
      describeLine(importHunk.index, importHunk.text.split('\n')[0]),
    );
  }
  if (!moduleExists(moduleDir)) {
    return reject(`el módulo ${moduleDir} no existe en apps/backend/src/modules`);
  }

  let outcome = null;
  for (const candidate of mountHunk.candidates) {
    if (candidate.text === '') continue;
    const attempt = analyzeMount({ hunk: candidate, imported, moduleDir, baseText });
    if (attempt.additive) {
      outcome = attempt;
      break;
    }
    outcome ??= attempt;
  }
  if (!outcome?.additive) return outcome ?? reject('el segundo bloque está vacío');

  return { additive: true, moduleDir, route: outcome.route, imported };
}

function analyzeMount({ hunk, imported, moduleDir, baseText }) {
  let rest = hunk.text;
  const firstLine = describeLine(hunk.index, hunk.text.split('\n')[0]);
  const moduleMatch = MODULE_STMT_RE.exec(rest);
  if (moduleMatch) {
    const [statement, , factory, args] = moduleMatch;
    if (!imported.includes(factory)) {
      return reject(`${factory} no viene del import del módulo ${moduleDir}`, firstLine);
    }
    if (!allPropsSimple(args)) {
      return reject('la construcción del módulo trae argumentos que no son simples', firstLine);
    }
    rest = rest.slice(statement.length).trim();
  }

  const useMatch = USE_STMT_RE.exec(rest);
  if (!useMatch) {
    return reject(
      "el montaje no tiene la forma app.use('<ruta>', create<M>Router({ … }))",
      firstLine,
    );
  }
  const [, route, routerFactory] = useMatch;
  let routerArgs = useMatch[3];
  if (!imported.includes(routerFactory)) {
    return reject(`${routerFactory} no viene del import del módulo ${moduleDir}`, firstLine);
  }
  for (let guard = 0; guard < 10; guard += 1) {
    const controller = CONTROLLER_RE.exec(routerArgs);
    if (!controller) break;
    if (!imported.includes(controller[1])) {
      return reject(`${controller[1]} no viene del import del módulo ${moduleDir}`, firstLine);
    }
    if (!allPropsSimple(controller[2])) {
      return reject('el controlador trae argumentos que no son simples', firstLine);
    }
    routerArgs = routerArgs.replace(controller[0], '__controller');
  }
  if (!splitProps(routerArgs).every((part) => PROP_RE.test(part) || VALUE_RE.test(part))) {
    return reject('el router trae argumentos que no son simples', firstLine);
  }

  for (const existing of baseText.matchAll(BASE_USE_PATH_RE)) {
    const other = existing[1];
    if (route === other || route.startsWith(`${other}/`) || other.startsWith(`${route}/`)) {
      return reject(`la ruta ${route} se solapa con la ruta existente ${other}`, firstLine);
    }
  }

  return { additive: true, route };
}
