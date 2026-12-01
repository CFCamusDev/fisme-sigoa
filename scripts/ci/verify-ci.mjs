#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_REPORT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'node_modules',
  '.cache',
  'sigoa-verify',
  'ci-report.json',
);

const REQUIRED_QUALITY_JOBS = new Set([
  'Rama y título del PR',
  'Seguridad de publicación',
  'Auditoría de dependencias',
  'Repetición de pruebas cambiadas',
  'Lint, tipos, pruebas y build',
]);

const JOBS_WITH_FACTS = new Set([
  'Repetición de pruebas cambiadas',
  'Lint, tipos, pruebas y build',
  'Pruebas end-to-end (Playwright)',
]);

/**
 * Selecciona el run más reciente cuyo SHA coincide con `headSha`, ignorando cancelados.
 * @param {Array<{ databaseId?: number, id?: number, headSha?: string, head_sha?: string, status?: string, conclusion?: string, createdAt?: string, created_at?: string, url?: string, html_url?: string, event?: string }>} runs
 * @param {string} headSha
 */
export function pickRunForSha(runs, headSha) {
  if (!headSha || !Array.isArray(runs)) return null;
  const matching = runs
    .filter((run) => {
      const sha = run.headSha ?? run.head_sha;
      const conclusion = run.conclusion ?? '';
      return sha === headSha && conclusion !== 'cancelled';
    })
    .sort((a, b) => {
      const da = new Date(a.createdAt ?? a.created_at ?? 0).getTime();
      const db = new Date(b.createdAt ?? b.created_at ?? 0).getTime();
      return db - da;
    });
  return matching[0] ?? null;
}

function isDeclaredE2eSkipAllowed(jobName, baseRef, headRef) {
  const runsE2e = baseRef === 'develop' || (baseRef === 'main' && String(headRef ?? '').startsWith('release/'));
  if (runsE2e) return false;
  if (REQUIRED_QUALITY_JOBS.has(jobName)) return false;
  return (
    jobName === 'Pruebas end-to-end (Playwright)' ||
    jobName.startsWith('E2E · Shard')
  );
}

/**
 * Evalúa los jobs de un run de CI y verifica la presencia de `ci-facts-*`.
 * @param {Array<Record<string, unknown>>} jobs
 * @param {{ baseRef?: string, headRef?: string, factsByJob?: Record<string, Record<string, unknown>>, requireFacts?: boolean }} [options]
 */
export function evaluateJobs(jobs, options = {}) {
  const baseRef = options.baseRef ?? 'develop';
  const headRef = options.headRef ?? '';
  const factsByJob = options.factsByJob ?? {};
  const requireFacts = options.requireFacts ?? true;

  if (!Array.isArray(jobs) || jobs.length === 0) {
    return {
      ok: false,
      reason: 'El run del CI no contiene jobs.',
      jobs: [],
      missingFacts: [],
    };
  }

  let allOk = true;
  const missingFacts = [];
  const evaluated = jobs.map((job) => {
    const name = String(job.name ?? '');
    const status = String(job.status ?? '');
    const conclusion = String(job.conclusion ?? '');
    const started = job.startedAt ?? job.started_at;
    const completed = job.completedAt ?? job.completed_at;
    const durationSeconds =
      started && completed
        ? Math.max(0, Math.round(((new Date(String(completed)).getTime() - new Date(String(started)).getTime()) / 1000) * 10) / 10)
        : null;

    const allowedSkip = conclusion === 'skipped' && isDeclaredE2eSkipAllowed(name, baseRef, headRef);
    const jobOk = conclusion === 'success' || allowedSkip;
    if (!jobOk) {
      allOk = false;
    }

    if (requireFacts && JOBS_WITH_FACTS.has(name) && conclusion === 'success' && !factsByJob[name]) {
      missingFacts.push(name);
      allOk = false;
    }

    return {
      name,
      status,
      conclusion,
      durationSeconds,
      allowedSkip,
      ok: jobOk && !missingFacts.includes(name),
    };
  });

  const reason =
    missingFacts.length > 0
      ? `Faltan artefactos ci-facts-* para: ${missingFacts.join(', ')}`
      : allOk
        ? 'Todos los jobs terminaron en verde o en omisión declarada.'
        : 'Uno o más jobs del CI no terminaron en éxito.';

  return { ok: allOk, reason, jobs: evaluated, missingFacts };
}

/**
 * Construye el informe `ci-report.json` consolidado.
 */
export function buildReport({ sha, prNumber, run, jobsEvaluation, factsByJob = {} }) {
  let executed = 0;
  let repeated = 0;
  const flakyTests = [];

  for (const fact of Object.values(factsByJob)) {
    if (!fact || typeof fact !== 'object') continue;
    if (typeof fact.executed === 'number') executed += fact.executed;
    if (typeof fact.repeatedTotal === 'number') repeated += fact.repeatedTotal;
    if (Array.isArray(fact.flaky)) {
      flakyTests.push(...fact.flaky);
    }
  }

  const hasFlaky = flakyTests.length > 0;
  const overallOk = Boolean(jobsEvaluation?.ok) && !hasFlaky;

  return {
    version: '1.0.0',
    sha,
    prNumber,
    run: {
      id: run?.databaseId ?? run?.id ?? null,
      url: run?.url ?? run?.html_url ?? '',
      event: run?.event ?? 'pull_request',
      status: run?.status ?? '',
      conclusion: run?.conclusion ?? '',
      createdAt: run?.createdAt ?? run?.created_at ?? '',
    },
    jobs: jobsEvaluation?.jobs ?? [],
    missingFacts: jobsEvaluation?.missingFacts ?? [],
    counts: {
      executed,
      repeated,
      flaky: flakyTests.length,
    },
    flakyTests,
    overallStatus: overallOk ? 'ok' : 'failed',
    exitCode: overallOk ? 0 : 1,
    reason: hasFlaky
      ? `Se detectaron ${flakyTests.length} prueba(s) flaky.`
      : (jobsEvaluation?.reason ?? ''),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Valida si un `ci-report.json` existente certifica el `HEAD` actual y el árbol limpio.
 */
export function validateStatus({ report, headSha, prNumber, isCleanTree }) {
  if (!report || typeof report !== 'object') {
    return { valid: false, reason: 'No existe ci-report.json. Ejecuta pnpm verify:ci primero.' };
  }
  if (!isCleanTree) {
    return { valid: false, reason: 'El árbol de trabajo tiene cambios sin confirmar.' };
  }
  if (report.sha !== headSha) {
    return {
      valid: false,
      reason: `El informe corresponde al SHA ${report.sha ?? '(ninguno)'}, no al HEAD actual (${headSha}).`,
    };
  }
  if (prNumber !== undefined && prNumber !== null && report.prNumber !== prNumber) {
    return {
      valid: false,
      reason: `El informe corresponde al PR #${report.prNumber}, no al PR #${prNumber}.`,
    };
  }
  if (report.overallStatus !== 'ok' || report.exitCode !== 0) {
    return { valid: false, reason: report.reason || 'El último run del CI no está en verde.' };
  }
  if ((report.flakyTests?.length ?? 0) > 0) {
    return { valid: false, reason: 'El informe reporta pruebas flaky.' };
  }
  return { valid: true, reason: 'Certificación del CI vigente y en verde.' };
}

export function parseArgs(argv) {
  let watch = false;
  let status = false;
  let reportPath = DEFAULT_REPORT_PATH;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--watch') {
      watch = true;
    } else if (arg === '--status') {
      status = true;
    } else if (arg === '--report') {
      reportPath = path.resolve(argv[++i] ?? '');
    } else {
      throw new Error(`Argumento desconocido: ${arg}`);
    }
  }
  return { watch, status, reportPath };
}

function runCommand(bin, args) {
  const res = spawnSync(bin, args, { encoding: 'utf8', env: process.env, shell: false });
  if (res.error) {
    if (res.error.code === 'ENOENT') {
      throw new Error(`No se encontró '${bin}' instalado en el PATH.`);
    }
    throw res.error;
  }
  return res;
}

function readFactsFromDir(dir) {
  const factsByJob = {};
  if (!fs.existsSync(dir)) return factsByJob;
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
          if (parsed && typeof parsed.job === 'string') {
            factsByJob[parsed.job] = parsed;
          }
        } catch {
          // Ignorar JSON malformado; evaluateJobs detectará si falta el fact requerido.
        }
      }
    }
  };
  walk(dir);
  return factsByJob;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const headRes = runCommand('git', ['rev-parse', 'HEAD']);
  if (headRes.status !== 0) {
    throw new Error('No se pudo obtener el HEAD actual de Git.');
  }
  const headSha = headRes.stdout.trim();
  const statusRes = runCommand('git', ['status', '--porcelain']);
  const isCleanTree = statusRes.status === 0 && statusRes.stdout.trim() === '';

  if (args.status) {
    const existing = fs.existsSync(args.reportPath)
      ? JSON.parse(fs.readFileSync(args.reportPath, 'utf8'))
      : null;
    const validation = validateStatus({ report: existing, headSha, isCleanTree });
    console.log(`[verify:ci:status] ${validation.valid ? 'OK' : 'ERROR'}: ${validation.reason}`);
    process.exitCode = validation.valid ? 0 : 1;
    return;
  }

  const prRes = runCommand('gh', ['pr', 'view', '--json', 'number,baseRefName,headRefName,isDraft']);
  if (prRes.status !== 0) {
    throw new Error('No hay un PR abierto para la rama actual o gh no está autenticado.');
  }
  const pr = JSON.parse(prRes.stdout);

  const runsRes = runCommand('gh', [
    'run',
    'list',
    '--workflow',
    'PR checks',
    '--commit',
    headSha,
    '--json',
    'databaseId,headSha,status,conclusion,createdAt,url,event',
  ]);
  if (runsRes.status !== 0) {
    throw new Error('No se pudieron listar los runs de PR checks con gh.');
  }
  let run = pickRunForSha(JSON.parse(runsRes.stdout), headSha);
  if (!run) {
    throw new Error(`No se encontró ningún run de 'PR checks' para el SHA ${headSha}. Empuja tus commits primero.`);
  }

  if (run.status !== 'completed') {
    if (!args.watch) {
      throw new Error(`El run ${run.databaseId} aún está en curso (${run.status}). Usa --watch para esperar.`);
    }
    const watchRes = spawnSync('gh', ['run', 'watch', String(run.databaseId)], {
      stdio: 'inherit',
      env: process.env,
      shell: false,
    });
    if (watchRes.status !== 0) {
      console.warn(`[verify:ci] gh run watch terminó con código ${watchRes.status}.`);
    }
  }

  const viewRes = runCommand('gh', [
    'run',
    'view',
    String(run.databaseId),
    '--json',
    'databaseId,headSha,status,conclusion,createdAt,url,event,jobs',
  ]);
  if (viewRes.status !== 0) {
    throw new Error(`No se pudo consultar el detalle del run ${run.databaseId}.`);
  }
  const viewData = JSON.parse(viewRes.stdout);
  run = viewData;

  const factsDir = path.join(path.dirname(args.reportPath), 'ci-facts', String(run.databaseId));
  fs.rmSync(factsDir, { recursive: true, force: true });
  fs.mkdirSync(factsDir, { recursive: true });
  runCommand('gh', ['run', 'download', String(run.databaseId), '--pattern', 'ci-facts-*', '--dir', factsDir]);
  const factsByJob = readFactsFromDir(factsDir);

  const jobsEvaluation = evaluateJobs(viewData.jobs ?? [], {
    baseRef: pr.baseRefName,
    headRef: pr.headRefName,
    factsByJob,
    requireFacts: true,
  });

  const report = buildReport({
    sha: headSha,
    prNumber: pr.number,
    run,
    jobsEvaluation,
    factsByJob,
  });

  fs.mkdirSync(path.dirname(args.reportPath), { recursive: true });
  fs.writeFileSync(args.reportPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`[verify:ci] Informe escrito en ${args.reportPath} (${report.overallStatus}).`);
  if (report.reason) {
    console.log(`[verify:ci] ${report.reason}`);
  }
  process.exitCode = report.exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`[verify:ci] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
