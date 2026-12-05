#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPrChangedFiles, normalizeRepoPath } from './changed-files.mjs';
import { MAX_COMMAND_LENGTH, writeFileList } from './vitest-file-list.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const INTEGRATION_RE = /^apps\/backend\/src\/.*\.integration\.test\.ts$/;
const E2E_RE = /^apps\/frontend\/e2e\/.*\.spec\.ts$/;

/**
 * Selecciona pruebas de integración y E2E nuevas o modificadas (ignorando eliminadas).
 * @param {Array<{ filename: string, status?: string }>} entries
 * @param {{ runE2e?: boolean }} [options]
 * @returns {{ integration: string[], e2e: string[] }}
 */
export function selectChangedRepeatableTests(entries, options = {}) {
  const runE2e = options.runE2e ?? true;
  const integration = new Set();
  const e2e = new Set();

  for (const entry of entries ?? []) {
    if (!entry || entry.status === 'removed') continue;
    const file = normalizeRepoPath(entry.filename);
    if (!file) continue;
    if (INTEGRATION_RE.test(file)) {
      integration.add(file);
    } else if (runE2e && E2E_RE.test(file)) {
      e2e.add(file);
    }
  }

  return {
    integration: Array.from(integration).sort(),
    e2e: Array.from(e2e).sort(),
  };
}

/**
 * Entorno de base de datos para los E2E del job de repetición. Con un worker, el E2E usa la base de
 * pruebas tal como está (`prepareTestDatabase` no la recrea) y la integración, repetida antes en el
 * mismo job, deja filas (p. ej. una plantilla `ACTA` mínima) que la siembra del E2E no reemplaza.
 * Los E2E usan por eso una base propia `<base>_e2e_test`, como la base limpia de los shards E2E.
 * @param {NodeJS.ProcessEnv} env
 * @returns {NodeJS.ProcessEnv}
 */
export function e2eDatabaseEnv(env) {
  const raw = env.TEST_DATABASE_URL || env.DATABASE_URL;
  if (!raw) return {};
  const url = new URL(raw);
  const name = url.pathname.replace(/^\//, '');
  const base = name.endsWith('_test') ? name.slice(0, -'_test'.length) : name;
  url.pathname = `/${base}_e2e_test`;
  const value = url.toString();
  return { TEST_DATABASE_URL: value, DATABASE_URL: value };
}

function quote(value) {
  return `"${value}"`;
}

/**
 * Construye los comandos de repetición (3x shuffle para integración, --repeat-each 3 para E2E).
 * @param {{ integration: string[], e2e: string[] }} selected
 * @param {{ repeat?: number, maxCommandLength?: number }} [options]
 */
export function buildRepeatCommands(selected, options = {}) {
  const repeat = options.repeat ?? 3;
  const maxLen = options.maxCommandLength ?? MAX_COMMAND_LENGTH;
  const commands = [];

  if (selected.integration.length > 0) {
    const relFiles = selected.integration.map((f) => f.replace(/^apps\/backend\//, ''));
    const baseCmd =
      'pnpm --filter backend exec vitest run --project integration --sequence.shuffle';
    const inlineCmd = `${baseCmd} ${relFiles.map(quote).join(' ')}`;
    const useList = inlineCmd.length > maxLen;
    for (let pass = 1; pass <= repeat; pass += 1) {
      commands.push({
        kind: 'integration',
        pass,
        command: useList ? baseCmd : inlineCmd,
        files: relFiles,
        ...(useList ? { fileList: { files: relFiles, packageDir: 'apps/backend' } } : {}),
      });
    }
  }

  if (selected.e2e.length > 0) {
    const relFiles = selected.e2e.map((f) => f.replace(/^apps\/frontend\//, ''));
    const cmd = `pnpm --filter frontend exec playwright test ${relFiles.map(quote).join(' ')} --repeat-each=${repeat} --retries=0`;
    commands.push({
      kind: 'e2e',
      pass: 1,
      command: cmd,
      files: relFiles,
    });
  }

  return commands;
}

function parseCliArgs(argv) {
  let detectOnly = false;
  let dryRun = false;
  let repeat = 3;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--detect-only') {
      detectOnly = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--repeat') {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 1) {
        throw new Error('--repeat requiere un entero positivo.');
      }
      repeat = value;
      i += 1;
    } else {
      throw new Error(`Argumento desconocido: ${arg}`);
    }
  }
  return { detectOnly, dryRun, repeat };
}

function appendSummary(text) {
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`, 'utf8');
  }
}

function writeOutput(key, value) {
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`, 'utf8');
  }
}

function writeFacts(data) {
  const factsPath = path.join(REPO_ROOT, 'tmp', 'ci-facts', 'repeticion.json');
  fs.mkdirSync(path.dirname(factsPath), { recursive: true });
  fs.writeFileSync(
    factsPath,
    JSON.stringify({ job: 'Repetición de pruebas cambiadas', ...data, flaky: [] }, null, 2),
    'utf8',
  );
}

function main() {
  const { detectOnly, dryRun, repeat } = parseCliArgs(process.argv.slice(2));
  const eventName = process.env.GITHUB_EVENT_NAME ?? '';
  const baseRef = process.env.GITHUB_BASE_REF ?? '';
  const headRef = process.env.GITHUB_HEAD_REF ?? '';
  const runE2e = baseRef === 'develop' || (baseRef === 'main' && headRef.startsWith('release/'));

  let entries = [];
  if (eventName === 'pull_request') {
    entries = fetchPrChangedFiles({
      repo: process.env.GITHUB_REPOSITORY ?? '',
      prNumber: process.env.PR_NUMBER ?? '',
    });
  }

  const selected = selectChangedRepeatableTests(entries, { runE2e });
  const hasIntegration = selected.integration.length > 0;
  const hasE2e = selected.e2e.length > 0;
  const hasAny = hasIntegration || hasE2e;

  writeOutput('has_integration', String(hasIntegration));
  writeOutput('has_e2e', String(hasE2e));
  writeOutput('has_any', String(hasAny));
  writeOutput('integration_count', String(selected.integration.length));
  writeOutput('e2e_count', String(selected.e2e.length));

  if (!hasAny) {
    console.log('[repeat-changed-tests] sin pruebas que repetir.');
    appendSummary(
      '### Repetición de pruebas cambiadas\n- Estado: **sin pruebas que repetir** (0 archivos de integración o E2E nuevos/modificados).',
    );
    writeFacts({ repeatedIntegration: 0, repeatedE2e: 0, repeatedTotal: 0 });
    return;
  }

  if (detectOnly) {
    console.log(
      `[repeat-changed-tests] detectadas: ${selected.integration.length} integración, ${selected.e2e.length} E2E.`,
    );
    return;
  }

  const commands = buildRepeatCommands(selected, { repeat });
  for (const item of commands) {
    console.log(`[repeat-changed-tests] [${item.kind}] pasada ${item.pass}: ${item.command}`);
    if (dryRun) continue;

    const listHandle = item.fileList ? writeFileList({ ...item.fileList, root: REPO_ROOT }) : null;
    const baseEnv =
      item.kind === 'e2e' ? { ...process.env, ...e2eDatabaseEnv(process.env) } : process.env;
    const env = listHandle ? { ...baseEnv, ...listHandle.env } : baseEnv;
    try {
      const res = spawnSync(item.command, { cwd: REPO_ROOT, env, stdio: 'inherit', shell: true });
      if (res.status !== 0) {
        appendSummary(
          `### Repetición de pruebas cambiadas\n- Estado: **falló** en ${item.kind} (pasada ${item.pass}).`,
        );
        process.exitCode = res.status ?? 1;
        return;
      }
    } finally {
      listHandle?.cleanup();
    }
  }

  appendSummary(
    `### Repetición de pruebas cambiadas\n- Integración (${repeat}x shuffle): ${selected.integration.length} archivo(s)\n- E2E (${repeat}x sin reintentos): ${selected.e2e.length} archivo(s)`,
  );
  writeFacts({
    repeatedIntegration: selected.integration.length * repeat,
    repeatedE2e: selected.e2e.length * repeat,
    repeatedTotal: (selected.integration.length + selected.e2e.length) * repeat,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
