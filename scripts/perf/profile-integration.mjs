#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileList } from '../ci/vitest-file-list.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const backendDir = path.join(repoRoot, 'apps', 'backend');

function toPosix(value) {
  return String(value ?? '').replace(/\\/g, '/');
}

function normalizeRelativeBackendPath(filePath) {
  const posix = toPosix(filePath);
  const idx = posix.indexOf('apps/backend/');
  if (idx >= 0) return posix.slice(idx + 'apps/backend/'.length);
  const srcIdx = posix.indexOf('src/');
  if (srcIdx >= 0) return posix.slice(srcIdx);
  return posix;
}

/**
 * Extrae los `n` archivos de integración más lentos desde un reporte JSON de Vitest.
 * @param {any} report
 * @param {number} [limit=10]
 */
export function slowestFiles(report, limit = 10) {
  const results = Array.isArray(report?.testResults) ? report.testResults : [];
  const mapped = results.map((entry) => {
    const startTime = typeof entry.startTime === 'number' ? entry.startTime : 0;
    const endTime = typeof entry.endTime === 'number' ? entry.endTime : startTime;
    const durationMs = Math.max(0, endTime - startTime);
    const assertions = Array.isArray(entry.assertionResults) ? entry.assertionResults : [];
    const testsDurationMs = assertions.reduce(
      (sum, item) => sum + (typeof item.duration === 'number' ? item.duration : 0),
      0,
    );
    const slowestTest = assertions.reduce(
      (best, item) => {
        const d = typeof item.duration === 'number' ? item.duration : 0;
        return d > best.durationMs ? { title: item.fullName || item.title || '', durationMs: d } : best;
      },
      { title: '', durationMs: 0 },
    );

    return {
      file: normalizeRelativeBackendPath(entry.name ?? ''),
      durationMs,
      testsCount: assertions.length,
      testsDurationMs,
      overheadMs: Math.max(0, durationMs - testsDurationMs),
      startTime,
      endTime,
      slowestTest,
    };
  });

  mapped.sort((a, b) => b.durationMs - a.durationMs);
  return mapped.slice(0, Math.max(0, limit));
}

/**
 * Analiza un reporte JSON de Vitest para separar arranque/globalSetup, cuerpo y cota inferior.
 * @param {any} report
 * @param {{ wallTimeMs?: number, runStartTimeMs?: number, workers?: number }} [options]
 */
export function analyzeReport(report, options = {}) {
  const files = slowestFiles(report, Number.MAX_SAFE_INTEGER);
  const workers = Math.max(1, Number(options.workers ?? 1));
  const reportStart = typeof report?.startTime === 'number' ? report.startTime : 0;
  const runStartTimeMs =
    typeof options.runStartTimeMs === 'number' ? options.runStartTimeMs : reportStart;

  let firstFileStart = Infinity;
  let lastFileEnd = 0;
  let sumFileDurationMs = 0;
  let sumTestsDurationMs = 0;
  let maxFileDurationMs = 0;
  let totalTests = 0;

  for (const item of files) {
    if (item.startTime > 0 && item.startTime < firstFileStart) firstFileStart = item.startTime;
    if (item.endTime > lastFileEnd) lastFileEnd = item.endTime;
    sumFileDurationMs += item.durationMs;
    sumTestsDurationMs += item.testsDurationMs;
    if (item.durationMs > maxFileDurationMs) maxFileDurationMs = item.durationMs;
    totalTests += item.testsCount;
  }

  const executionSpanMs =
    firstFileStart !== Infinity && lastFileEnd >= firstFileStart ? lastFileEnd - firstFileStart : 0;
  const wallTimeMs =
    typeof options.wallTimeMs === 'number' && options.wallTimeMs > 0
      ? options.wallTimeMs
      : executionSpanMs;
  const startupAndSetupMs =
    firstFileStart !== Infinity && runStartTimeMs > 0
      ? Math.max(0, firstFileStart - runStartTimeMs)
      : Math.max(0, wallTimeMs - executionSpanMs);
  const teardownMs =
    lastFileEnd > 0 && runStartTimeMs > 0
      ? Math.max(0, runStartTimeMs + wallTimeMs - lastFileEnd)
      : 0;
  const fixedNonExecutionMs = Math.max(0, wallTimeMs - executionSpanMs);
  const theoreticalMinMs = Math.max(maxFileDurationMs, sumFileDurationMs / workers);
  const sumOverheadMs = Math.max(0, sumFileDurationMs - sumTestsDurationMs);

  return {
    fileCount: files.length,
    totalTests,
    workers,
    wallTimeMs,
    executionSpanMs,
    startupAndSetupMs,
    teardownMs,
    fixedNonExecutionMs,
    sumFileDurationMs,
    sumTestsDurationMs,
    sumOverheadMs,
    maxFileDurationMs,
    theoreticalMinMs,
    slowest: files.slice(0, 10),
  };
}

/**
 * Ajusta una recta `wallTimeMs = fixedMs + slopeMsPerFile * fileCount` por mínimos cuadrados.
 * @param {Array<{ fileCount: number, wallTimeMs: number }>} points
 */
export function fitFixedAndVariable(points) {
  if (!Array.isArray(points) || points.length === 0) {
    return { fixedMs: 0, slopeMsPerFile: 0, r2: 0 };
  }
  if (points.length === 1) {
    return { fixedMs: points[0].wallTimeMs, slopeMsPerFile: 0, r2: 1 };
  }

  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.fileCount, 0) / n;
  const meanY = points.reduce((s, p) => s + p.wallTimeMs, 0) / n;

  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.fileCount - meanX;
    num += dx * (p.wallTimeMs - meanY);
    den += dx * dx;
  }

  if (den === 0) {
    return { fixedMs: meanY, slopeMsPerFile: 0, r2: 1 };
  }

  const slopeMsPerFile = num / den;
  const fixedMs = meanY - slopeMsPerFile * meanX;

  let ssTot = 0;
  let ssRes = 0;
  for (const p of points) {
    const pred = fixedMs + slopeMsPerFile * p.fileCount;
    ssTot += (p.wallTimeMs - meanY) ** 2;
    ssRes += (p.wallTimeMs - pred) ** 2;
  }
  const r2 = ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);

  return { fixedMs, slopeMsPerFile, r2 };
}

function listAllIntegrationFiles() {
  return fs
    .globSync('src/**/*.integration.test.ts', { cwd: backendDir })
    .map(toPosix)
    .sort();
}

function loadEnvFileIfPresent(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function runSingleProfile({ files, workers, timeoutMs }) {
  const outJson = path.join(
    os.tmpdir(),
    `sigoa-vitest-profile-${process.pid}-${Date.now()}.json`,
  );
  const listHandle = writeFileList({ files, cwd: backendDir });
  const env = {
    ...process.env,
    ...listHandle.env,
    ...(workers ? { TEST_DB_WORKERS: String(workers) } : {}),
  };

  const startedAt = Date.now();
  try {
    const cmd = `pnpm --filter backend exec vitest run --project integration --reporter=json --outputFile="${outJson}"`;
    const res = spawnSync(cmd, {
      cwd: repoRoot,
      shell: true,
      env,
      stdio: 'inherit',
      timeout: timeoutMs,
    });
    const wallTimeMs = Date.now() - startedAt;
    if (res.status !== 0 && !fs.existsSync(outJson)) {
      throw new Error(`Vitest falló (status=${res.status}) y no generó reporte JSON.`);
    }
    const report = JSON.parse(fs.readFileSync(outJson, 'utf8'));
    return {
      exitCode: res.status ?? 1,
      analysis: analyzeReport(report, {
        wallTimeMs,
        runStartTimeMs: startedAt,
        workers: workers ?? Number(process.env.TEST_DB_WORKERS || 4),
      }),
    };
  } finally {
    listHandle.cleanup();
    try {
      fs.rmSync(outJson, { force: true });
    } catch {
      // Ignora error de limpieza
    }
  }
}

function parseCliArgs(argv) {
  const args = {
    counts: [1, 82, 174],
    workers: undefined,
    timeoutMs: 480_000,
    outDir: path.join(repoRoot, 'tmp', 'perf-affected'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--counts') {
      args.counts = argv[i + 1]
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      i += 1;
    } else if (arg === '--workers') {
      args.workers = Number(argv[i + 1]);
      i += 1;
    } else if (arg === '--timeout-ms') {
      args.timeoutMs = Number(argv[i + 1]);
      i += 1;
    }
  }
  return args;
}

function main() {
  loadEnvFileIfPresent(path.join(repoRoot, '.env'));
  loadEnvFileIfPresent(path.join(backendDir, '.env'));
  const args = parseCliArgs(process.argv.slice(2));
  const allFiles = listAllIntegrationFiles();
  const smallFirst = 'src/test/db/reset-database.integration.test.ts';
  const ordered = [smallFirst, ...allFiles.filter((f) => f !== smallFirst)];

  const runs = [];
  for (const count of args.counts) {
    const slice = ordered.slice(0, Math.min(count, ordered.length));
    console.log(`\n[profile-integration] Ejecutando ${slice.length} archivo(s)...`);
    const result = runSingleProfile({
      files: slice,
      workers: args.workers,
      timeoutMs: args.timeoutMs,
    });
    runs.push(result);
    console.log(
      `[profile-integration] ${slice.length} archivo(s): wall=${(result.analysis.wallTimeMs / 1000).toFixed(1)}s, startup/setup=${(result.analysis.startupAndSetupMs / 1000).toFixed(1)}s, teardown=${(result.analysis.teardownMs / 1000).toFixed(1)}s, span=${(result.analysis.executionSpanMs / 1000).toFixed(1)}s`,
    );
  }

  const fit = fitFixedAndVariable(
    runs.map((r) => ({ fileCount: r.analysis.fileCount, wallTimeMs: r.analysis.wallTimeMs })),
  );

  fs.mkdirSync(args.outDir, { recursive: true });
  const jsonPath = path.join(args.outDir, 't-087-04-profile.json');
  const mdPath = path.join(args.outDir, 't-087-04-profile.md');
  const payload = { generatedAt: new Date().toISOString(), fit, runs };
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), 'utf8');

  const lines = [
    '# Perfilado de integración (T-087-04)',
    '',
    `- **Tiempo fijo estimado:** ${(fit.fixedMs / 1000).toFixed(2)} s`,
    `- **Pendiente por archivo:** ${(fit.slopeMsPerFile / 1000).toFixed(3)} s/archivo`,
    `- **R²:** ${fit.r2.toFixed(4)}`,
    '',
    '## Corridas',
    '',
    '| Archivos | Tests | Workers | Total (s) | Arranque+Setup (s) | Span ejecución (s) | Teardown (s) | Cota mín. teórica (s) |',
    '|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...runs.map((r) => {
      const a = r.analysis;
      return `| ${a.fileCount} | ${a.totalTests} | ${a.workers} | ${(a.wallTimeMs / 1000).toFixed(1)} | ${(a.startupAndSetupMs / 1000).toFixed(1)} | ${(a.executionSpanMs / 1000).toFixed(1)} | ${(a.teardownMs / 1000).toFixed(1)} | ${(a.theoreticalMinMs / 1000).toFixed(1)} |`;
    }),
    '',
    '## Archivos más lentos (última corrida)',
    '',
    '| Archivo | Duración (s) | Tests (s) | Overhead (s) | Prueba más lenta |',
    '|---|---:|---:|---:|---|',
    ...(runs.at(-1)?.analysis.slowest ?? []).map(
      (s) =>
        `| ${s.file} | ${(s.durationMs / 1000).toFixed(2)} | ${(s.testsDurationMs / 1000).toFixed(2)} | ${(s.overheadMs / 1000).toFixed(2)} | ${s.slowestTest.title} (${(s.slowestTest.durationMs / 1000).toFixed(2)} s) |`,
    ),
    '',
  ];
  fs.writeFileSync(mdPath, lines.join('\n'), 'utf8');
  console.log(`\nInforme guardado en ${mdPath} y ${jsonPath}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
