import path from 'node:path';
import { toPosixPath } from './graph.mjs';
import { diffLines } from './routes-diff.mjs';
import { SHARED_BARREL } from './symbols.mjs';

const SHARED_PREFIX = 'packages/shared/';
const BARREL_EXPORT_RE =
  /^export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+'\.\/([A-Za-z0-9_./-]+)\.js';$/;

function isTestFile(file) {
  return /\.(test|spec)\.(ts|tsx|mts|js|jsx|mjs)$/.test(file);
}

function reject(reason, file) {
  return { additive: false, reason, file };
}

/**
 * Reconoce un cambio aditivo en `packages/shared` (HU-094, CA5): solo archivos nuevos y líneas
 * `export … from './<nuevo>.js'` agregadas al barril. Cualquier otra cosa devuelve
 * `additive: false` con el motivo y se mantiene la regla actual (E2E completo).
 * @param {{ changedFiles: string[], contentReader: { readBase: Function, readHead: Function } | null, graph: any }} params
 * @returns {null | { additive: true, files: string[], newSourceFiles: string[], importers: string[] } | { additive: false, reason: string, file?: string }}
 */
export function analyzeAdditiveShared({ changedFiles, contentReader, graph }) {
  const sharedChanged = changedFiles
    .map(toPosixPath)
    .filter((file) => file.startsWith(SHARED_PREFIX));
  if (sharedChanged.length === 0) return null;
  if (!contentReader) return reject('no hay lector de contenidos para comparar packages/shared');

  const newFiles = new Set();
  for (const file of sharedChanged) {
    if (file === SHARED_BARREL) continue;
    if (!file.startsWith(`${SHARED_PREFIX}src/`) || !/\.ts$/.test(file)) {
      return reject('cambió un archivo de packages/shared que no es código de src', file);
    }
    if (contentReader.readBase(file) !== null) {
      return reject('se modificó un archivo existente de packages/shared', file);
    }
    if (contentReader.readHead(file) === null) {
      return reject('se eliminó un archivo de packages/shared', file);
    }
    newFiles.add(file);
  }

  if (sharedChanged.includes(SHARED_BARREL)) {
    const baseText = contentReader.readBase(SHARED_BARREL);
    const headText = contentReader.readHead(SHARED_BARREL);
    if (baseText === null || headText === null) {
      return reject('no se pudo leer el barril de packages/shared', SHARED_BARREL);
    }
    const { added, removed } = diffLines(baseText, headText);
    if (removed.length > 0) {
      return reject(
        `el barril eliminó o modificó la línea: ${removed[0].text.trim()}`,
        SHARED_BARREL,
      );
    }
    const dir = path.posix.dirname(SHARED_BARREL);
    for (const line of added) {
      const text = line.text.trim();
      if (text === '') continue;
      const match = BARREL_EXPORT_RE.exec(text);
      if (!match) {
        return reject(`línea agregada al barril no reconocida: ${text}`, SHARED_BARREL);
      }
      const target = path.posix.normalize(`${dir}/${match[1]}.ts`);
      if (!newFiles.has(target)) {
        return reject(`el barril exporta un archivo que no es nuevo: ${match[1]}`, SHARED_BARREL);
      }
    }
  }

  const newSourceFiles = [...newFiles].filter((file) => !isTestFile(file)).sort();
  const importers = new Set();
  for (const file of newSourceFiles) {
    for (const importer of graph?.reverse?.get(file) ?? []) {
      if (!importer.startsWith(SHARED_PREFIX)) importers.add(importer);
    }
  }
  return {
    additive: true,
    files: sharedChanged.sort(),
    newSourceFiles,
    importers: [...importers].sort(),
  };
}
