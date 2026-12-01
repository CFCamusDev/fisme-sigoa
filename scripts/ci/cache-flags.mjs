#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VALID_TOOLS = new Set(['eslint', 'prettier', 'tsc']);

/**
 * Determina si se deben usar cachés locales según las variables de entorno.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function shouldUseCache(env = process.env) {
  const isSet = (value) => Boolean(value && value !== '0' && value !== 'false');
  return !isSet(env.CI) && !isSet(env.SIGOA_NO_CACHE);
}

/**
 * Interpreta los argumentos `<tool> <package> -- <args...>`.
 * @param {string[]} argv
 * @returns {{ tool: string, pkg: string, toolArgs: string[] }}
 */
export function parseCacheArgs(argv) {
  const sepIndex = argv.indexOf('--');
  const head = sepIndex === -1 ? argv : argv.slice(0, sepIndex);
  const toolArgs = sepIndex === -1 ? [] : argv.slice(sepIndex + 1);
  const [tool, pkg] = head;

  if (!tool || !VALID_TOOLS.has(tool)) {
    throw new Error(`Herramienta inválida para caché: ${tool ?? '(vacía)'}. Usa eslint, prettier o tsc.`);
  }
  if (!pkg || !/^[a-z0-9_-]+$/i.test(pkg)) {
    throw new Error(`Nombre de paquete inválido para caché: ${pkg ?? '(vacío)'}.`);
  }

  return { tool, pkg, toolArgs };
}

/**
 * Devuelve las banderas de caché para la herramienta y paquete indicados.
 * @param {string} tool
 * @param {string} pkg
 * @param {{ repoRoot?: string, env?: NodeJS.ProcessEnv, pathImpl?: typeof path }} [options]
 * @returns {string[]}
 */
export function buildCacheFlags(tool, pkg, options = {}) {
  const env = options.env ?? process.env;
  if (!shouldUseCache(env)) return [];

  const pathImpl = options.pathImpl ?? path;
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT;

  if (tool === 'eslint') {
    const cacheDir = pathImpl.join(repoRoot, 'node_modules', '.cache', 'eslint', pkg) + pathImpl.sep;
    return ['--cache', '--cache-location', cacheDir, '--cache-strategy', 'content'];
  }
  if (tool === 'prettier') {
    const cacheFile = pathImpl.join(repoRoot, 'node_modules', '.cache', 'prettier', pkg);
    return ['--cache', '--cache-strategy', 'content', '--cache-location', cacheFile];
  }
  if (tool === 'tsc') {
    const tsBuildInfo = pathImpl.join(repoRoot, 'node_modules', '.cache', 'tsc', `${pkg}.tsbuildinfo`);
    return ['--incremental', '--tsBuildInfoFile', tsBuildInfo];
  }
  return [];
}

/**
 * Construye los argumentos finales de ejecución de `pnpm exec`.
 * @param {string[]} argv
 * @param {{ repoRoot?: string, env?: NodeJS.ProcessEnv, pathImpl?: typeof path }} [options]
 */
export function buildToolCommand(argv, options = {}) {
  const { tool, pkg, toolArgs } = parseCacheArgs(argv);
  const cacheFlags = buildCacheFlags(tool, pkg, options);
  return {
    tool,
    pkg,
    args: ['exec', tool, ...toolArgs, ...cacheFlags],
    cacheFlags,
  };
}

function ensureCacheParentDir(tool, pkg, repoRoot) {
  if (tool === 'eslint') {
    fs.mkdirSync(path.join(repoRoot, 'node_modules', '.cache', 'eslint', pkg), { recursive: true });
  } else if (tool === 'prettier') {
    fs.mkdirSync(path.join(repoRoot, 'node_modules', '.cache', 'prettier'), { recursive: true });
  } else if (tool === 'tsc') {
    fs.mkdirSync(path.join(repoRoot, 'node_modules', '.cache', 'tsc'), { recursive: true });
  }
}

function quoteShellArg(arg) {
  if (/[\s"*?<>|]/.test(arg)) {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return arg;
}

function main() {
  const { tool, pkg, args, cacheFlags } = buildToolCommand(process.argv.slice(2), {
    repoRoot: DEFAULT_REPO_ROOT,
    env: process.env,
  });

  if (cacheFlags.length > 0) {
    ensureCacheParentDir(tool, pkg, DEFAULT_REPO_ROOT);
  }

  const result =
    process.platform === 'win32'
      ? spawnSync(`pnpm ${args.map(quoteShellArg).join(' ')}`, {
          cwd: process.cwd(),
          env: process.env,
          stdio: 'inherit',
          shell: true,
        })
      : spawnSync('pnpm', args, {
          cwd: process.cwd(),
          env: process.env,
          stdio: 'inherit',
          shell: false,
        });
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
