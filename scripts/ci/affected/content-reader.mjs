import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { toPosixPath } from './graph.mjs';

const MISSING_IN_GIT_RE = /exists on disk, but not in|does not exist in|path '.*' does not exist/i;

function readFromGitRef(root, ref, relPath, execFn) {
  try {
    return execFn('git', ['show', `${ref}:${relPath}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 20 * 1024 * 1024,
    });
  } catch (error) {
    const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : '';
    const message = error instanceof Error ? error.message : String(error);
    if (MISSING_IN_GIT_RE.test(stderr) || MISSING_IN_GIT_RE.test(message)) {
      return null;
    }
    throw new Error(`No se pudo leer '${relPath}' en '${ref}': ${stderr || message}`, { cause: error });
  }
}

function readFromWorkingTree(root, relPath) {
  const abs = path.resolve(root, relPath);
  try {
    return fs.readFileSync(abs, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

/**
 * Crea un lector de contenidos para comparar `baseRef` contra `headRef` (o el árbol de trabajo).
 * @param {{ root?: string, baseRef?: string, headRef?: string | null, exec?: typeof execFileSync }} [options]
 * @returns {{ readBase: (filePath: string) => string | null, readHead: (filePath: string) => string | null }}
 */
export function createContentReader(options = {}) {
  const root = options.root ?? process.cwd();
  const baseRef = options.baseRef ?? 'develop';
  const headRef = options.headRef ?? null;
  const execFn = options.exec ?? execFileSync;

  return {
    readBase(filePath) {
      const rel = toPosixPath(filePath);
      if (!rel) return null;
      return readFromGitRef(root, baseRef, rel, execFn);
    },
    readHead(filePath) {
      const rel = toPosixPath(filePath);
      if (!rel) return null;
      if (headRef) {
        return readFromGitRef(root, headRef, rel, execFn);
      }
      return readFromWorkingTree(root, rel);
    },
  };
}

/**
 * Lector en memoria para pruebas unitarias.
 * @param {{ base?: Record<string, string>, head?: Record<string, string> }} [fixtures]
 */
export function createVirtualContentReader(fixtures = {}) {
  const baseMap = new Map();
  const headMap = new Map();
  for (const [k, v] of Object.entries(fixtures.base ?? {})) {
    baseMap.set(toPosixPath(k), v);
  }
  for (const [k, v] of Object.entries(fixtures.head ?? {})) {
    headMap.set(toPosixPath(k), v);
  }
  return {
    readBase(filePath) {
      return baseMap.get(toPosixPath(filePath)) ?? null;
    },
    readHead(filePath) {
      return headMap.get(toPosixPath(filePath)) ?? null;
    },
  };
}
