#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractFailedVitestFiles, findInsufficientSelection } from '../ci/affected/audit.mjs';
import { createContentReader } from '../ci/affected/content-reader.mjs';
import { buildGraph, toPosixPath } from '../ci/affected/graph.mjs';
import { classifyTestFile, loadRules } from '../ci/affected/rules.mjs';
import {
  decideE2eScope,
  loadSpecMap,
  runSelection,
  selectAffected,
} from '../ci/affected/select.mjs';
import { refineSharedEdges } from '../ci/affected/symbols.mjs';
import { runAdditiveCases } from './affected-harness-additive.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_SAMPLES_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'affected-harness.samples.json',
);
const DEFAULT_REPORT_PATH = path.join(repoRoot, 'tmp', 'perf-affected', 'harness-report.json');
const COMMAND_TIMEOUT_MS = 20 * 60 * 1000;

/**
 * Interpreta los argumentos del arnés de validación.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const result = {
    mode: 'diffs',
    count: 12,
    withIntegration: false,
    resume: false,
    historyOnly: false,
    e2eTimeoutMs: 180_000,
    samplesPath: DEFAULT_SAMPLES_PATH,
    outPath: DEFAULT_REPORT_PATH,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode') {
      const value = argv[i + 1];
      if (
        value !== 'diffs' &&
        value !== 'inject' &&
        value !== 'inject-e2e' &&
        value !== 'additive'
      ) {
        throw new Error(
          `--mode debe ser 'diffs', 'inject', 'inject-e2e' o 'additive' (recibido: '${value ?? ''}').`,
        );
      }
      result.mode = value;
      i += 1;
    } else if (arg === '--count') {
      const value = argv[i + 1];
      if (!value || !/^[0-9]+$/.test(value) || Number(value) < 1) {
        throw new Error(`--count debe ser un entero positivo (recibido: '${value ?? ''}').`);
      }
      result.count = Number(value);
      i += 1;
    } else if (arg === '--with-integration') {
      result.withIntegration = true;
    } else if (arg === '--resume') {
      result.resume = true;
    } else if (arg === '--history-only') {
      result.historyOnly = true;
    } else if (arg === '--e2e-timeout') {
      const value = argv[i + 1];
      if (!value || !/^[0-9]+$/.test(value) || Number(value) < 1000) {
        throw new Error(`--e2e-timeout debe ser >= 1000 ms (recibido: '${value ?? ''}').`);
      }
      result.e2eTimeoutMs = Number(value);
      i += 1;
    } else if (arg === '--samples') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--samples requiere una ruta.');
      result.samplesPath = path.resolve(repoRoot, value);
      i += 1;
    } else if (arg === '--out') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--out requiere una ruta.');
      result.outPath = path.resolve(repoRoot, value);
      i += 1;
    } else {
      throw new Error(`Argumento desconocido: ${arg}`);
    }
  }
  return result;
}

/**
 * Comprueba invariantes baratas sobre un diff de PR:
 * toda prueba cambiada debe quedar seleccionada y se informa si hubo archivo desconocido.
 * @param {{ changedFiles: string[], selectionResult: Record<string, any>, rules?: Record<string, any> }} params
 */
export function checkDiffInvariants({ changedFiles, selectionResult, rules = loadRules() }) {
  const missingChangedTests = [];
  if (selectionResult.mode !== 'all') {
    const sel = selectionResult.selection ?? {};
    const selectedSet = new Set([
      ...(sel.backendUnit ?? []),
      ...(sel.backendIntegration ?? []),
      ...(sel.frontend ?? []),
      ...(sel.shared ?? []),
    ]);

    for (const rawFile of changedFiles || []) {
      const file = toPosixPath(rawFile);
      const cat = classifyTestFile(file, rules);
      if (!cat) continue;
      if (cat === 'e2e') {
        if (sel.e2e?.scope === 'full') continue;
        if (
          sel.e2e?.scope === 'files' &&
          Array.isArray(sel.e2e.files) &&
          sel.e2e.files.includes(file)
        ) {
          continue;
        }
        missingChangedTests.push(file);
      } else if (!selectedSet.has(file)) {
        missingChangedTests.push(file);
      }
    }
  }

  const unknownReason =
    selectionResult.mode === 'all' &&
    (selectionResult.allReason?.code === 'unknown-file' ||
      /Archivo desconocido/i.test(selectionResult.reason ?? ''))
      ? (selectionResult.allReason?.detail ?? selectionResult.reason)
      : null;

  return {
    ok: missingChangedTests.length === 0,
    missingChangedTests: missingChangedTests.sort(),
    unknownReason,
  };
}

/**
 * Inserta un `throw` después de los `import` estáticos de un módulo para forzar fallo al cargarlo.
 * @param {string} content
 */
export function injectThrowIntoSource(content) {
  const lines = content.split(/\r?\n/);
  let insertAt = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (
      trimmed.startsWith('import ') ||
      trimmed.startsWith('import{') ||
      trimmed.startsWith('import*')
    ) {
      insertAt = i + 1;
    } else if (insertAt > 0 && trimmed === '') {
      insertAt = i + 1;
    } else if (
      trimmed !== '' &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/*') &&
      !trimmed.startsWith('*')
    ) {
      break;
    }
  }
  lines.splice(insertAt, 0, "throw new Error('__SIGOA_HARNESS_INJECT__');");
  return lines.join('\n');
}

/**
 * Compara las pruebas que fallaron tras inyectar un defecto con la selección calculada para esa muestra.
 * Rechaza muestras que caen inesperadamente en «todo», superan `maxSelected` o no provocan fallos.
 */
export function compareInjectFailureWithSelection({
  sample,
  sampleFile,
  failedTests,
  selectionResult,
  root = repoRoot,
}) {
  const targetFile = sample?.file ?? sampleFile;
  const allowAll = sample?.allowAll ?? false;
  const maxSelected = sample?.maxSelected ?? null;

  const missingTests = findInsufficientSelection({
    failedTests,
    selection: selectionResult,
    root,
  });

  const t = selectionResult?.totals ?? {};
  const selectedTotal =
    (t.backendUnit?.selected ?? 0) +
    (t.backendIntegration?.selected ?? 0) +
    (t.frontend?.selected ?? 0) +
    (t.shared?.selected ?? 0);

  const unexpectedAll = !allowAll && selectionResult?.mode === 'all';
  const exceededMaxSelected = typeof maxSelected === 'number' && selectedTotal > maxSelected;
  const ineffective = !Array.isArray(failedTests) || failedTests.length === 0;
  const ok = missingTests.length === 0 && !unexpectedAll && !exceededMaxSelected && !ineffective;

  const suggestions = [];
  if (unexpectedAll) {
    suggestions.push(
      `La muestra '${targetFile}' cayó en modo 'all' (${selectionResult?.allReason?.code ?? selectionResult?.reason})`,
    );
  }
  if (exceededMaxSelected) {
    suggestions.push(
      `Selección (${selectedTotal}) superó maxSelected (${maxSelected}) para '${targetFile}'`,
    );
  }
  if (ineffective) {
    suggestions.push(`Inyección ineficaz en '${targetFile}': ninguna prueba falló`);
  }
  if (missingTests.length > 0) {
    suggestions.push(`Revisar scripts/ci/affected/rules.json o symbols.mjs para ${targetFile}`);
  }

  return {
    ok,
    kind: sample?.kind ?? 'source',
    sampleFile: targetFile,
    mode: selectionResult?.mode ?? 'affected',
    selectedTotal,
    failedCount: failedTests.length,
    missingTests,
    unexpectedAll,
    exceededMaxSelected,
    ineffective,
    suggestion: suggestions.length > 0 ? suggestions.join('; ') : null,
  };
}

/**
 * Modifica la versión de una dependencia en el JSON de `package.json` para simular su actualización.
 * @param {string} rawJson
 * @param {string} pkgName
 */
export function bumpPackageDependencyVersion(rawJson, pkgName) {
  const parsed = JSON.parse(rawJson);
  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    if (parsed[field] && typeof parsed[field][pkgName] === 'string') {
      parsed[field][pkgName] = `${parsed[field][pkgName]}-harness`;
      return `${JSON.stringify(parsed, null, 2)}\n`;
    }
  }
  parsed.dependencies = { ...(parsed.dependencies ?? {}), [pkgName]: '0.0.0-harness' };
  return `${JSON.stringify(parsed, null, 2)}\n`;
}

/**
 * Genera el cargador ESM `--import` temporal que falla al resolver `pkgName` (CA9).
 * Usa `pathToFileURL` para portabilidad Windows/Linux (R14).
 * @param {string} tempDir
 * @param {string} pkgName
 */
export function createDependencyFaultLoader(tempDir, pkgName) {
  fs.mkdirSync(tempDir, { recursive: true });
  const hooksPath = path.join(tempDir, 'harness-dep-hooks.mjs');
  const registerPath = path.join(tempDir, 'harness-dep-register.mjs');
  const hooksCode = [
    `const TARGET_PKG = ${JSON.stringify(pkgName)};`,
    'function matchesTargetPackage(specifier) {',
    '  if (!specifier) return false;',
    '  if (specifier === TARGET_PKG || specifier.startsWith(`${TARGET_PKG}/`)) return true;',
    "  const norm = String(specifier).replaceAll('\\\\', '/');",
    '  return (',
    '    norm.includes(`/node_modules/${TARGET_PKG}/`) ||',
    '    norm.endsWith(`/node_modules/${TARGET_PKG}`)',
    '  );',
    '}',
    'export async function resolve(specifier, context, nextResolve) {',
    '  if (matchesTargetPackage(specifier)) {',
    '    throw new Error(`__SIGOA_HARNESS_DEP_INJECT__:${TARGET_PKG}`);',
    '  }',
    '  return nextResolve(specifier, context);',
    '}',
    '',
  ].join('\n');
  const hooksUrl = pathToFileURL(hooksPath).href;
  const registerCode = [
    "import { register } from 'node:module';",
    `register(${JSON.stringify(hooksUrl)});`,
    '',
  ].join('\n');
  fs.writeFileSync(hooksPath, hooksCode, 'utf8');
  fs.writeFileSync(registerPath, registerCode, 'utf8');
  return {
    hooksPath,
    registerPath,
    nodeOptionsFlag: `--import=${pathToFileURL(registerPath).href}`,
  };
}

/**
 * Restaura un archivo modificado usando `git checkout -- <archivo>`.
 */
export function restoreFileWithGit(filePath, root = repoRoot, execFn = execFileSync) {
  execFn('git', ['checkout', '--', filePath], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const SUBJECT_PREFIX_REGEX = /^(feat|fix|refactor|test|perf)(?:\([^)]+\))?!?:\s+/i;

/**
 * Selecciona hasta `count` commits del primer padre de `baseRef` cuyo asunto empiece por
 * `feat`, `fix`, `refactor`, `test` o `perf` (compatible con historial lineal squash y merges).
 * @param {{ baseRef?: string, count?: number, root?: string, exec?: typeof execFileSync }} [options]
 * @returns {Array<{ sha: string, subject: string }>}
 */
export function selectHarnessCommits(options = {}) {
  const baseRef = options.baseRef ?? 'develop';
  const count = options.count ?? 12;
  const root = options.root ?? repoRoot;
  const execFn = options.exec ?? execFileSync;

  const logRaw = execFn('git', ['log', baseRef, '--first-parent', '--format=%H%x09%s'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const selected = [];
  for (const line of logRaw.split(/\r?\n/)) {
    if (!line) continue;
    const tabIdx = line.indexOf('\t');
    if (tabIdx === -1) continue;
    const sha = line.slice(0, tabIdx).trim();
    const subject = line.slice(tabIdx + 1).trim();
    if (!sha || !SUBJECT_PREFIX_REGEX.test(subject)) continue;
    selected.push({ sha, subject });
    if (selected.length >= count) break;
  }
  return selected;
}

/**
 * Ejecuta el modo `diffs` sobre los últimos N commits elegibles del primer padre de `baseRef`.
 * Si `commitsAnalyzed` es 0, devuelve `ok: false` y `error` («0 casos analizados»).
 */
export function runDiffsMode(args = {}) {
  const root = args.root ?? repoRoot;
  const baseRef = args.baseRef ?? 'develop';
  const count = args.count ?? 12;
  const execFn = args.exec ?? execFileSync;

  const commits = selectHarnessCommits({ baseRef, count, root, exec: execFn });
  if (commits.length === 0) {
    return {
      mode: 'diffs',
      checkedAt: new Date().toISOString(),
      commitsAnalyzed: 0,
      ok: false,
      error:
        '0 casos analizados: no se encontraron commits feat/fix/refactor/test/perf en el primer padre.',
      items: [],
    };
  }

  const rules = loadRules();
  const graph = buildGraph({ root, schemaPath: rules.prisma?.schema });
  refineSharedEdges(graph);

  const items = [];
  let hasFailures = false;

  for (const { sha, subject } of commits) {
    const parentsRaw = execFn('git', ['rev-list', '--parents', '-n', '1', sha], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    const parentCount = parentsRaw.split(/\s+/).length - 1;

    const diffRaw =
      parentCount >= 1
        ? execFn(
            'git',
            [
              '-c',
              'core.quotepath=false',
              'diff',
              '--name-only',
              '--diff-filter=d',
              `${sha}^1..${sha}`,
            ],
            { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
          )
        : execFn(
            'git',
            ['-c', 'core.quotepath=false', 'diff-tree', '--no-commit-id', '--name-only', '-r', sha],
            { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
          );

    const diffFiles = diffRaw
      .split(/\r?\n/)
      .map((f) => toPosixPath(f))
      .filter(Boolean);

    const baseReader = createContentReader({
      root,
      baseRef: parentCount >= 1 ? `${sha}^1` : sha,
      headRef: sha,
      exec: execFn,
    });
    const contentReader =
      parentCount >= 1
        ? baseReader
        : {
            readBase: () => null,
            readHead: (filePath) => baseReader.readHead(filePath),
          };

    const selectionResult = selectAffected({
      changedFiles: diffFiles,
      graph,
      rules,
      contentReader,
    });
    const inv = checkDiffInvariants({ changedFiles: diffFiles, selectionResult, rules });
    if (!inv.ok) hasFailures = true;

    const t = selectionResult.totals;
    const selectedTotal =
      t.backendUnit.selected +
      t.backendIntegration.selected +
      t.frontend.selected +
      t.shared.selected;
    const suiteTotal =
      t.backendUnit.total + t.backendIntegration.total + t.frontend.total + t.shared.total;

    items.push({
      commit: sha.slice(0, 8),
      subject,
      changedCount: diffFiles.length,
      mode: selectionResult.mode,
      reason: selectionResult.reason,
      allReason: selectionResult.allReason ?? null,
      scopes: selectionResult.scopes ?? null,
      selectedTotal,
      suiteTotal,
      e2eScope: selectionResult.selection.e2e.scope,
      ...inv,
    });
  }

  const allItems = items.filter((item) => item.mode === 'all');
  const allByUnknown = allItems.filter((item) => item.allReason?.code === 'unknown-file');
  const allByGlobal = allItems.filter((item) => item.allReason?.code !== 'unknown-file');
  const missingChangedTestsCount = items.reduce(
    (acc, item) => acc + item.missingChangedTests.length,
    0,
  );
  const summary = {
    totalCommits: items.length,
    affectedCount: items.length - allItems.length,
    allCount: allItems.length,
    allByGlobalCount: allByGlobal.length,
    allByUnknownCount: allByUnknown.length,
    missingChangedTestsCount,
    globalReasons: allByGlobal.map((item) => ({
      commit: item.commit,
      subject: item.subject,
      code: item.allReason?.code ?? 'global-trigger',
      file: item.allReason?.file ?? null,
      detail: item.allReason?.detail ?? item.reason,
    })),
    unknownReasons: allByUnknown.map((item) => ({
      commit: item.commit,
      subject: item.subject,
      file: item.allReason?.file ?? null,
      detail: item.allReason?.detail ?? item.unknownReason,
    })),
    ca10Goals: {
      maxAllCount: 5,
      maxUnknownCount: 0,
      maxMissingChangedTests: 0,
      passed: allItems.length <= 5 && allByUnknown.length === 0 && missingChangedTestsCount === 0,
    },
  };

  return {
    mode: 'diffs',
    checkedAt: new Date().toISOString(),
    commitsAnalyzed: items.length,
    ok: !hasFailures,
    summary,
    items,
  };
}

/**
 * Formatea un resumen en Markdown con los motivos de «todo» y las metas de CA10.
 * @param {ReturnType<typeof runDiffsMode>} report
 * @returns {string}
 */
export function formatDiffsMarkdownSummary(report) {
  const s = report.summary ?? {};
  const lines = [];
  lines.push('# Resumen del arnés de diffs (CA10)');
  lines.push('');
  lines.push(`- Fecha: ${report.checkedAt}`);
  lines.push(`- Commits analizados: ${report.commitsAnalyzed}`);
  lines.push(`- Modo afectadas: ${s.affectedCount ?? 0} · Modo todo: ${s.allCount ?? 0}`);
  lines.push(`- Todo por disparador global / regla: ${s.allByGlobalCount ?? 0}`);
  lines.push(`- Todo por archivo desconocido: ${s.allByUnknownCount ?? 0}`);
  lines.push(`- Pruebas cambiadas fuera de la selección: ${s.missingChangedTestsCount ?? 0}`);
  lines.push(
    `- Metas CA10 (<= 5 todo, 0 desconocido, 0 fuera de selección): ${s.ca10Goals?.passed ? 'CUMPLE' : 'NO CUMPLE'}`,
  );
  lines.push('');

  if ((s.globalReasons ?? []).length > 0 || (s.unknownReasons ?? []).length > 0) {
    lines.push('## Commits en modo «todo»');
    lines.push('');
    lines.push('| Commit | Código | Archivo | Motivo | Asunto |');
    lines.push('|---|---|---|---|---|');
    for (const g of s.globalReasons ?? []) {
      lines.push(`| ${g.commit} | ${g.code} | ${g.file ?? '—'} | ${g.detail} | ${g.subject} |`);
    }
    for (const u of s.unknownReasons ?? []) {
      lines.push(`| ${u.commit} | unknown-file | ${u.file ?? '—'} | ${u.detail} | ${u.subject} |`);
    }
    lines.push('');
  }

  lines.push('## Detalle de commits');
  lines.push('');
  lines.push('| Commit | Modo | Seleccionadas | E2E | Motivo | Asunto |');
  lines.push('|---|---|---|---|---|---|');
  for (const item of report.items ?? []) {
    const ratio = `${item.selectedTotal}/${item.suiteTotal}`;
    lines.push(
      `| ${item.commit} | ${item.mode} | ${ratio} | ${item.e2eScope} | ${item.allReason?.detail ?? item.reason ?? ''} | ${item.subject} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function loadBackendIntegrationEnv(root) {
  const result = {};
  const envFile = path.join(root, 'apps', 'backend', '.env');
  if (!fs.existsSync(envFile)) return result;
  for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (key !== 'TEST_DATABASE_URL' && key !== 'DATABASE_URL') continue;
    if (process.env[key]) continue;
    const val = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (val) result[key] = val;
  }
  return result;
}

const HARNESS_PROBE_DB_PREFIX = 'sigoa_harness_probe';

function withDatabaseName(rawUrl, dbName) {
  const url = new URL(rawUrl);
  url.pathname = `/${dbName}`;
  return url.toString();
}

async function dropHarnessProbeDatabases(baseUrl) {
  if (!baseUrl) return;
  const backendRequire = createRequire(path.join(repoRoot, 'apps', 'backend', 'package.json'));
  const pgModule = backendRequire('pg');
  const Client = pgModule.Client ?? pgModule.default?.Client;
  if (!Client) return;
  const client = new Client({
    connectionString: withDatabaseName(baseUrl, 'postgres'),
    connectionTimeoutMillis: 10_000,
  });
  try {
    await client.connect();
    const res = await client.query('SELECT datname FROM pg_database WHERE datname LIKE $1', [
      `${HARNESS_PROBE_DB_PREFIX}%`,
    ]);
    for (const row of res.rows) {
      await client.query(
        'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
        [row.datname],
      );
      await client.query(`DROP DATABASE IF EXISTS "${row.datname}" WITH (FORCE)`);
    }
  } finally {
    await client.end().catch(() => {});
  }
}

function runVitestJson(commandArgs, outJsonPath, extraEnv = {}) {
  fs.rmSync(outJsonPath, { force: true });
  const execRes = spawnSync(
    'pnpm',
    [...commandArgs, '--reporter=json', `--outputFile.json=${outJsonPath}`],
    {
      cwd: repoRoot,
      shell: true,
      stdio: 'pipe',
      timeout: COMMAND_TIMEOUT_MS,
      env: { ...process.env, ...extraEnv },
    },
  );
  if (execRes.error && 'code' in execRes.error && execRes.error.code === 'ETIMEDOUT') {
    throw new Error(`Tiempo máximo agotado (20 min) ejecutando: pnpm ${commandArgs.join(' ')}`);
  }
  if (!fs.existsSync(outJsonPath)) return [];
  const parsed = JSON.parse(fs.readFileSync(outJsonPath, 'utf8'));
  if (parsed.success === false && (parsed.numTotalTestSuites ?? 0) === 0) {
    throw new Error(
      `Vitest terminó sin ejecutar suites en: pnpm ${commandArgs.join(' ')} (probable fallo de globalSetup).`,
    );
  }
  return extractFailedVitestFiles(parsed, repoRoot);
}

async function runInjectMode(args) {
  const status = execFileSync('git', ['status', '--porcelain'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();
  if (status !== '') {
    throw new Error('El modo --mode inject requiere el árbol de trabajo limpio.');
  }

  const samplesConfig = JSON.parse(fs.readFileSync(args.samplesPath, 'utf8'));
  const samples = samplesConfig.samples ?? [];
  const tempDir = path.join(repoRoot, 'tmp', 'perf-affected');
  fs.mkdirSync(tempDir, { recursive: true });
  const integrationEnv = args.withIntegration ? loadBackendIntegrationEnv(repoRoot) : {};

  let activeCleanup = null;
  const cleanupActive = () => {
    if (activeCleanup) {
      try {
        activeCleanup();
      } catch {
        // Ignorar en limpieza
      }
      activeCleanup = null;
    }
  };
  const onSignal = () => {
    cleanupActive();
    process.exit(1);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  const items = [];
  let allOk = true;

  try {
    for (const sample of samples) {
      const kind = sample.kind ?? 'source';
      const relFile = toPosixPath(sample.file);
      const absFile = path.resolve(repoRoot, relFile);

      if (sample.requiresIntegration && !args.withIntegration) {
        items.push({
          ok: true,
          skipped: true,
          kind,
          sampleFile: relFile,
          reason: 'Omitida sin --with-integration',
        });
        continue;
      }

      let extraEnv = {};
      const tempFiles = [];
      let probeBaseUrl = null;

      if (kind === 'prisma-model') {
        const migDir = path.dirname(absFile);
        fs.mkdirSync(migDir, { recursive: true });
        activeCleanup = () => fs.rmSync(migDir, { recursive: true, force: true });
        const table = sample.table ?? 'programs';
        fs.writeFileSync(
          absFile,
          `-- Harness additive probe\nCREATE UNIQUE INDEX "harness_${table}_fail_idx" ON "${table}" ((1));\n`,
          'utf8',
        );
        probeBaseUrl =
          integrationEnv.TEST_DATABASE_URL ||
          process.env.TEST_DATABASE_URL ||
          integrationEnv.DATABASE_URL ||
          process.env.DATABASE_URL ||
          null;
        if (probeBaseUrl) {
          const probeUrl = withDatabaseName(probeBaseUrl, `${HARNESS_PROBE_DB_PREFIX}_test`);
          extraEnv = {
            TEST_DATABASE_URL: probeUrl,
            DATABASE_URL: probeUrl,
          };
          await dropHarnessProbeDatabases(probeBaseUrl);
        }
      } else if (kind === 'dependency') {
        const original = fs.readFileSync(absFile, 'utf8');
        activeCleanup = () => {
          restoreFileWithGit(relFile, repoRoot);
          for (const f of tempFiles) fs.rmSync(f, { force: true });
        };
        fs.writeFileSync(
          absFile,
          bumpPackageDependencyVersion(original, sample.packageName),
          'utf8',
        );
        const loader = createDependencyFaultLoader(tempDir, sample.packageName);
        tempFiles.push(loader.hooksPath, loader.registerPath);
        extraEnv = {
          NODE_OPTIONS: [process.env.NODE_OPTIONS, loader.nodeOptionsFlag]
            .filter(Boolean)
            .join(' '),
        };
      } else if (kind === 'data-file') {
        activeCleanup = () => restoreFileWithGit(relFile, repoRoot);
        fs.writeFileSync(absFile, '{}\n', 'utf8');
      } else {
        const original = fs.readFileSync(absFile, 'utf8');
        activeCleanup = () => restoreFileWithGit(relFile, repoRoot);
        fs.writeFileSync(absFile, injectThrowIntoSource(original), 'utf8');
      }

      try {
        const selectionResult = runSelection({ root: repoRoot, changedFiles: [relFile] });

        const failedTests = [
          ...runVitestJson(
            ['--filter', 'backend', 'exec', 'vitest', 'run', '--project', 'unit'],
            path.join(tempDir, 'harness-backend-unit.json'),
            extraEnv,
          ),
          ...runVitestJson(
            ['--filter', 'frontend', 'exec', 'vitest', 'run'],
            path.join(tempDir, 'harness-frontend.json'),
            extraEnv,
          ),
          ...runVitestJson(
            ['--filter', '@sigoa/shared', 'exec', 'vitest', 'run'],
            path.join(tempDir, 'harness-shared.json'),
            extraEnv,
          ),
        ];

        if (args.withIntegration) {
          failedTests.push(
            ...runVitestJson(
              ['--filter', 'backend', 'exec', 'vitest', 'run', '--project', 'integration'],
              path.join(tempDir, 'harness-backend-integration.json'),
              { ...integrationEnv, ...extraEnv },
            ),
          );
        }

        const comparison = compareInjectFailureWithSelection({
          sample,
          sampleFile: relFile,
          failedTests,
          selectionResult,
          root: repoRoot,
        });
        if (!comparison.ok) allOk = false;
        items.push(comparison);
      } finally {
        cleanupActive();
        if (probeBaseUrl) {
          await dropHarnessProbeDatabases(probeBaseUrl);
        }
      }
    }
  } finally {
    cleanupActive();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }

  return {
    mode: 'inject',
    checkedAt: new Date().toISOString(),
    samplesTested: items.filter((i) => !i.skipped).length,
    ok: allOk,
    items,
  };
}

/**
 * Inyecta un fallo dentro del cuerpo de la primera función o componente exportado (para que el servidor
 * arranque pero falle al ejecutar la ruta o pantalla afectada). Si no encuentra bloque, usa `injectThrowIntoSource`.
 * @param {string} content
 */
export function injectRuntimeFault(content) {
  const fnMatch = content.match(
    /(export\s+(?:async\s+)?function\s+\w+[^{]*\{|export\s+const\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^{=]+)?=>\s*\{|(?:async\s+)?function\s+\w+[^{]*\{)/,
  );
  if (fnMatch && typeof fnMatch.index === 'number') {
    const idx = fnMatch.index + fnMatch[0].length;
    return `${content.slice(0, idx)}\n  throw new Error('__SIGOA_HARNESS_E2E__');\n${content.slice(idx)}`;
  }
  return injectThrowIntoSource(content);
}

/**
 * Extrae las rutas de specs E2E fallidos desde un informe JSON de Playwright.
 * @param {string} jsonPath
 */
export function extractPlaywrightFailedSpecs(jsonPath) {
  if (!fs.existsSync(jsonPath)) return [];
  const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const failed = new Set();

  function walkSuite(suite) {
    for (const spec of suite?.specs ?? []) {
      const hasFailure = (spec.tests ?? []).some(
        (t) =>
          t.status === 'unexpected' ||
          (t.results ?? []).some((r) => r.status === 'failed' || r.status === 'timedOut'),
      );
      if (hasFailure && spec.file) {
        const norm = toPosixPath(spec.file);
        const rel = norm.startsWith('apps/frontend/e2e/')
          ? norm
          : `apps/frontend/e2e/${norm.replace(/^e2e\//, '')}`;
        failed.add(rel);
      }
    }
    for (const child of suite?.suites ?? []) {
      walkSuite(child);
    }
  }

  for (const suite of report?.suites ?? []) {
    walkSuite(suite);
  }
  return Array.from(failed).sort();
}

/**
 * Compara la selección E2E calculada para un commit histórico con los specs que ese commit modificó.
 */
export function compareCommitE2eSelection({ commit, changedFiles, specMap, rules = loadRules() }) {
  const e2eScope = decideE2eScope(changedFiles, rules, null, specMap);
  const changedSpecs = changedFiles
    .map((f) => toPosixPath(f))
    .filter((f) => /^apps\/frontend\/e2e\/[^/]+\.spec\.ts$/.test(f))
    .sort();
  const selectedSet = new Set(e2eScope.files ?? []);
  const uncoveredChangedSpecs =
    e2eScope.scope === 'files' ? changedSpecs.filter((s) => !selectedSet.has(s)) : [];

  return {
    commit: commit.slice(0, 8),
    e2eScope: e2eScope.scope,
    selectedCount: e2eScope.scope === 'files' ? (e2eScope.files?.length ?? 0) : null,
    changedSpecs,
    uncoveredChangedSpecs,
    ok: uncoveredChangedSpecs.length === 0,
  };
}

/**
 * Compara los specs E2E que fallaron tras inyectar un fallo con la selección `decideE2eScope`.
 */
export function compareInjectE2eResult({ target, kind, sampleFile, failedSpecs, e2eScope }) {
  const selectedSet = new Set(e2eScope?.files ?? []);
  const missingSpecs =
    e2eScope?.scope === 'full'
      ? []
      : (failedSpecs ?? []).filter((spec) => !selectedSet.has(toPosixPath(spec)));
  const ok = (failedSpecs?.length ?? 0) > 0 && missingSpecs.length === 0;
  return {
    target,
    kind,
    sampleFile,
    e2eScope: e2eScope?.scope ?? 'unknown',
    selectedCount: e2eScope?.files?.length ?? 0,
    failedSpecs,
    missingSpecs,
    ineffective: (failedSpecs?.length ?? 0) === 0,
    ok,
  };
}

function collectRecentFrontendHuCommits(limit = 15) {
  try {
    const out = execFileSync(
      'git',
      ['log', `-n`, String(limit), '--format=%H', '--grep=HU-', '--', 'apps/frontend/src/'],
      { cwd: repoRoot, encoding: 'utf8' },
    ).trim();
    if (!out) return [];
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

async function runInjectE2eMode(args) {
  const rules = loadRules();
  const specMap = loadSpecMap(repoRoot);
  if (!specMap) {
    throw new Error('No se encontró apps/frontend/e2e/spec-map.json');
  }

  const huCommits = collectRecentFrontendHuCommits(15);
  const historyComparison = huCommits.map((sha) => {
    const rawFiles = execFileSync(
      'git',
      ['diff-tree', '--no-commit-id', '--name-only', '-r', sha],
      { cwd: repoRoot, encoding: 'utf8' },
    ).trim();
    const changedFiles = rawFiles ? rawFiles.split(/\r?\n/).filter(Boolean) : [];
    return compareCommitE2eSelection({ commit: sha, changedFiles, specMap, rules });
  });

  if (args.historyOnly) {
    return {
      mode: 'inject-e2e',
      checkedAt: new Date().toISOString(),
      historyCommitsAnalyzed: historyComparison.length,
      historyComparison,
      samplesTested: 0,
      omissions: 0,
      ok: historyComparison.every((c) => c.ok),
      items: [],
    };
  }

  const status = execFileSync('git', ['status', '--porcelain'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();
  if (status !== '') {
    throw new Error('El modo --mode inject-e2e requiere el árbol de trabajo limpio.');
  }

  const samplesConfig = JSON.parse(fs.readFileSync(args.samplesPath, 'utf8'));
  const e2eSamples = samplesConfig.e2eSamples ?? [];
  const tempDir = path.join(repoRoot, 'tmp', 'perf-affected');
  fs.mkdirSync(tempDir, { recursive: true });

  const previousItems =
    args.resume && fs.existsSync(args.outPath)
      ? (JSON.parse(fs.readFileSync(args.outPath, 'utf8')).items ?? [])
      : [];
  const doneKeys = new Set(previousItems.map((i) => `${i.target}:${i.kind}:${i.sampleFile}`));
  const items = [...previousItems];

  for (const sample of e2eSamples) {
    const key = `${sample.target}:${sample.kind}:${sample.file}`;
    if (doneKeys.has(key)) continue;

    const absFile = path.resolve(repoRoot, sample.file);
    const original = fs.readFileSync(absFile, 'utf8');
    const jsonOut = path.join(tempDir, 'playwright-inject-e2e.json');
    fs.rmSync(jsonOut, { force: true });

    try {
      fs.writeFileSync(absFile, injectRuntimeFault(original), 'utf8');
      const e2eScope = decideE2eScope([sample.file], rules, null, specMap);
      spawnSync('pnpm', ['--filter', 'frontend', 'exec', 'playwright', 'test', '--reporter=json'], {
        cwd: repoRoot,
        shell: os.type() === 'Windows_NT',
        timeout: args.e2eTimeoutMs,
        stdio: 'inherit',
        env: {
          ...process.env,
          PLAYWRIGHT_JSON_OUTPUT_NAME: jsonOut,
        },
      });
      const failedSpecs = extractPlaywrightFailedSpecs(jsonOut);
      const comparison = compareInjectE2eResult({
        target: sample.target,
        kind: sample.kind,
        sampleFile: sample.file,
        failedSpecs,
        e2eScope,
      });
      items.push(comparison);
      fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
      fs.writeFileSync(
        args.outPath,
        `${JSON.stringify({ mode: 'inject-e2e', historyComparison, items }, null, 2)}\n`,
        'utf8',
      );
    } finally {
      restoreFileWithGit(sample.file, repoRoot);
    }
  }

  const omissions = items.reduce((acc, item) => acc + (item.missingSpecs?.length ?? 0), 0);
  return {
    mode: 'inject-e2e',
    checkedAt: new Date().toISOString(),
    historyCommitsAnalyzed: historyComparison.length,
    historyComparison,
    samplesTested: items.length,
    omissions,
    ok: omissions === 0 && historyComparison.every((c) => c.ok),
    items,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let report;
  if (args.mode === 'inject') {
    report = await runInjectMode(args);
  } else if (args.mode === 'inject-e2e') {
    report = await runInjectE2eMode(args);
  } else if (args.mode === 'additive') {
    report = runAdditiveCases();
  } else {
    report = runDiffsMode(args);
  }

  fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
  fs.writeFileSync(args.outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  if (report.mode === 'diffs' && report.commitsAnalyzed > 0) {
    const summaryPath = path.join(path.dirname(args.outPath), 'harness-summary.md');
    fs.writeFileSync(summaryPath, formatDiffsMarkdownSummary(report), 'utf8');
    console.log(`Resumen Markdown guardado en ${path.relative(repoRoot, summaryPath)}`);
  }

  console.log(
    `Informe del arnés (${report.mode}) guardado en ${path.relative(repoRoot, args.outPath)}`,
  );
  if (report.error) {
    console.error(`Error: ${report.error}`);
  }
  console.log(`Resultado: ${report.ok ? 'OK' : 'CON OBSERVACIONES'}`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
