import { execFileSync } from 'node:child_process';
import path from 'node:path';

export const FIX_COMMIT_RE = /^fix(\([^)]+\))?:/;

// «Tiempo agotado» de un grupo con la base accesible no es infraestructura (HU-094): se clasifica
// aparte como `timeout`. Aquí solo quedan los fallos de red, de puerto y de proceso terminado.
const INFRA_ERROR_RE =
  /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EADDRINUSE|database.*down|base de datos.*caída|puerto ocupado|SIGTERM|SIGKILL|killed/i;

const TIMEOUT_ERROR_RE = /^\s*Tiempo agotado/i;

/**
 * Un paso cortado por el plazo del script (`timedOut` o su mensaje «Tiempo agotado»).
 * @param {{ timedOut?: boolean, error?: unknown }} check
 */
export function isTimedOutCheck(check) {
  return (
    check?.timedOut === true ||
    (typeof check?.error === 'string' && TIMEOUT_ERROR_RE.test(check.error))
  );
}

function toPosix(p) {
  return String(p ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

/**
 * Determina si un archivo cambiado por la corrección es transversal (condición 3 del umbral).
 * @param {string} rawFile
 */
export function isTransversalFixFile(rawFile) {
  const file = toPosix(rawFile);
  if (!file) return false;
  if (file.startsWith('packages/shared/')) return true;
  if (file.startsWith('apps/backend/prisma/')) return true;
  if (file.startsWith('apps/backend/src/test/db/')) return true;
  if (/\/setup[^/]*\.ts$/.test(file) || /^setup[^/]*\.ts$/.test(file)) return true;
  if (/\/vitest\.config\./.test(file) || /^vitest\.config\./.test(file)) return true;
  if (/\/playwright\.config\./.test(file) || /^playwright\.config\./.test(file)) return true;
  if (/\/tsconfig[^/]*\.json$/.test(file) || /^tsconfig[^/]*\.json$/.test(file)) return true;
  if (file === 'package.json' || /\/package\.json$/.test(file)) return true;
  if (file === 'pnpm-lock.yaml') return true;
  if (
    (/\/test\//.test(file) || file.startsWith('test/')) &&
    !/\.(test|spec)\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file)
  ) {
    return true;
  }
  return false;
}

/**
 * Determina si un archivo cambiado toca un contrato (condición 4 del umbral).
 * @param {string} rawFile
 */
export function isContractFixFile(rawFile) {
  const file = toPosix(rawFile);
  if (!file) return false;
  if (/\.dto\.ts$/.test(file)) return true;
  if (file === 'apps/backend/openapi/openapi.json') return true;
  if (/seed-authorization[^/]*\.ts$/.test(file)) return true;
  if (/\/permissions\.(ts|json)$/.test(file)) return true;
  return false;
}

/**
 * Parsea los argumentos de `--rerun-failed`.
 * @param {string[]} argv
 */
export function parseRerunArgs(argv) {
  let rerunFailed = false;
  let causes = null;
  let noFallback = false;
  let explain = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--rerun-failed') {
      rerunFailed = true;
    } else if (arg === '--no-fallback') {
      noFallback = true;
    } else if (arg === '--explain') {
      explain = true;
    } else if (arg === '--causes') {
      const val = argv[i + 1];
      if (!val || !/^[0-9]+$/.test(val) || Number(val) < 1) {
        throw new Error(`--causes debe ser un entero positivo (recibido: '${val ?? ''}').`);
      }
      causes = Number(val);
      i += 1;
    }
  }

  return { rerunFailed, causes, noFallback, explain };
}

/**
 * Extrae las comprobaciones, grupos y archivos fallidos de un informe base.
 * @param {Record<string, any> | null} baseReport
 */
export function extractBaseFailureSummary(baseReport) {
  if (!baseReport || typeof baseReport !== 'object') {
    return {
      failedChecks: [],
      failedGroups: [],
      failedFiles: [],
      infraFailure: false,
      timeoutChecks: [],
      onlyTimeouts: false,
      round: 0,
    };
  }

  const checks = Array.isArray(baseReport.checks) ? baseReport.checks : [];
  const failedChecks = checks.filter((c) => c && (c.status === 'failed' || c.status === 'error'));

  const groupSet = new Set();
  const fileSet = new Set();
  let infraFailure = baseReport.testDatabase?.reachable === false;
  const timeoutChecks = [];

  for (const check of failedChecks) {
    const grp = check.parallelGroup || check.group;
    if (grp) groupSet.add(grp);
    if (isTimedOutCheck(check)) {
      // Con la base accesible es lentitud del grupo, no infraestructura (HU-094).
      if (check.id) timeoutChecks.push(check.id);
    } else if (typeof check.error === 'string' && INFRA_ERROR_RE.test(check.error)) {
      infraFailure = true;
    }
    if (Array.isArray(check.failedFiles)) {
      for (const f of check.failedFiles) fileSet.add(toPosix(f));
    }
    if (typeof check.error === 'string') {
      const matches = check.error.matchAll(
        /(?:apps|packages|scripts)\/[A-Za-z0-9_./-]+\.(?:test|spec)\.(?:ts|tsx|mjs|js)/g,
      );
      for (const m of matches) {
        fileSet.add(toPosix(m[0]));
      }
    }
  }

  if (Array.isArray(baseReport.failedFiles)) {
    for (const f of baseReport.failedFiles) fileSet.add(toPosix(f));
  }

  const round =
    typeof baseReport.round === 'number' ? baseReport.round : baseReport.combined === true ? 2 : 1;

  const onlyTimeouts =
    failedChecks.length > 0 &&
    failedChecks.every((check) => isTimedOutCheck(check) && check.id) &&
    fileSet.size === 0;

  return {
    failedChecks,
    failedGroups: Array.from(groupSet).sort(),
    failedFiles: Array.from(fileSet).sort(),
    infraFailure,
    timeoutChecks: timeoutChecks.sort(),
    onlyTimeouts,
    round,
  };
}

/**
 * Evalúa el umbral de repetición dirigida frente a las 6 condiciones y la regla de 3.ª ronda.
 */
export function evaluateRerunThreshold({
  baseReport,
  currentHeadSha,
  currentBranch,
  fixDiffFiles = [],
  fixCommits = [],
  declaredCauses = null,
  selectionResult = null,
  now = new Date(),
  maxAgeHours = 24,
}) {
  if (!baseReport || typeof baseReport !== 'object') {
    return {
      decision: 'full',
      thresholdRule: 'missing-base',
      reason: 'No existe un informe base de modo local para --rerun-failed.',
    };
  }

  const summary = extractBaseFailureSummary(baseReport);

  if (baseReport.overallStatus === 'ok' && summary.failedChecks.length === 0) {
    return {
      decision: 'none',
      thresholdRule: 'already-green',
      reason: 'El informe base ya está en verde; no hay fallos que repetir.',
      summary,
    };
  }

  // Tercera ronda sobre la misma causa (AGENTS.md §12)
  if (summary.round >= 2 || baseReport.combined === true || baseReport.rerun) {
    return {
      decision: 'blocked',
      blocked: true,
      thresholdRule: 'third-round',
      reason:
        'Tercera ronda sobre la misma causa: detente, marca las tareas afectadas como Bloqueado y reporta según AGENTS.md §12.',
      summary,
    };
  }

  // Condición 6: rama distinta, > 24 h, o commits no fix(...)
  if (baseReport.branch && currentBranch && baseReport.branch !== currentBranch) {
    return {
      decision: 'full',
      thresholdRule: 'condition-6-branch',
      reason: `El informe base pertenece a otra rama (${baseReport.branch} vs ${currentBranch}).`,
      summary,
    };
  }

  const completedAt = baseReport.completedAt ? new Date(baseReport.completedAt) : null;
  if (!completedAt || Number.isNaN(completedAt.getTime())) {
    return {
      decision: 'full',
      thresholdRule: 'condition-6-age',
      reason: 'El informe base no tiene fecha de finalización válida.',
      summary,
    };
  }
  const ageHours = (now.getTime() - completedAt.getTime()) / (1000 * 60 * 60);
  if (ageHours > maxAgeHours) {
    return {
      decision: 'full',
      thresholdRule: 'condition-6-age',
      reason: `El informe base tiene ${ageHours.toFixed(1)} h (máximo ${maxAgeHours} h).`,
      summary,
    };
  }

  const nonFixCommits = fixCommits.filter((msg) => !FIX_COMMIT_RE.test(String(msg ?? '').trim()));
  if (nonFixCommits.length > 0) {
    return {
      decision: 'full',
      thresholdRule: 'condition-6-commits',
      reason: `El diff entre ${baseReport.headSha} y ${currentHeadSha} incluye commits que no son fix(...).`,
      summary,
    };
  }

  // Condición 5: fallo de infraestructura
  if (summary.infraFailure) {
    return {
      decision: 'full',
      thresholdRule: 'condition-5-infra',
      reason:
        'Fallo de infraestructura en el informe base (base caída, puerto ocupado o proceso terminado).',
      summary,
    };
  }

  // Tiempo agotado con la base accesible (HU-094): se repiten solo esos grupos con su misma selección
  // (no hay corrección que cambie lo afectado) y nunca una ejecución completa.
  if (summary.onlyTimeouts && fixDiffFiles.length === 0) {
    return {
      decision: 'partial',
      thresholdRule: 'timeout-rerun',
      reason: `Tiempo agotado con la base accesible en ${summary.timeoutChecks.join(', ')}: se repite solo ese grupo con su selección.`,
      summary,
    };
  }

  // Condición 2: fallos en 2 o más grupos
  if (summary.failedGroups.length >= 2) {
    return {
      decision: 'full',
      thresholdRule: 'condition-2-groups',
      reason: `Fallos en 2 o más grupos (${summary.failedGroups.join(', ')}).`,
      summary,
    };
  }

  // Condición 1: 3 o más causas declaradas, o subdeclaración frente a grupos/archivos fallidos (D5)
  if (typeof declaredCauses === 'number') {
    if (declaredCauses >= 3) {
      return {
        decision: 'full',
        thresholdRule: 'condition-1-causes',
        reason: `3 o más causas distintas declaradas (${declaredCauses}).`,
        summary,
      };
    }
    if (summary.failedGroups.length > declaredCauses) {
      return {
        decision: 'full',
        thresholdRule: 'condition-1-underdeclared',
        reason: `Causas declaradas (${declaredCauses}) menores que los grupos fallidos (${summary.failedGroups.length}).`,
        summary,
      };
    }
  }

  // Condición 4: > 10 archivos o contrato
  const normalizedFixFiles = fixDiffFiles.map(toPosix);
  if (normalizedFixFiles.length > 10) {
    return {
      decision: 'full',
      thresholdRule: 'condition-4-files',
      reason: `La corrección cambia más de 10 archivos (${normalizedFixFiles.length}).`,
      summary,
    };
  }
  const contractFile = normalizedFixFiles.find(isContractFixFile);
  if (contractFile) {
    return {
      decision: 'full',
      thresholdRule: 'condition-4-contract',
      reason: `La corrección toca un contrato (${contractFile}).`,
      summary,
    };
  }

  // Condición 3: corrección transversal o motor responde «todo»
  const transversalFile = normalizedFixFiles.find(isTransversalFixFile);
  if (transversalFile) {
    return {
      decision: 'full',
      thresholdRule: 'condition-3-transversal',
      reason: `La corrección toca un archivo transversal (${transversalFile}).`,
      summary,
    };
  }
  if (selectionResult?.mode === 'all') {
    return {
      decision: 'full',
      thresholdRule: 'condition-3-selection-all',
      reason: `El motor de selección respondió «todo» (${selectionResult.reason ?? 'transversal'}).`,
      summary,
    };
  }

  return {
    decision: 'partial',
    thresholdRule: null,
    reason: `Repetición dirigida autorizada (${summary.failedChecks.length} check(s) fallido(s), ${normalizedFixFiles.length} archivo(s) corregido(s)).`,
    summary,
  };
}

/**
 * Construye el plan de ejecución parcial para `--rerun-failed`.
 */
export function buildRerunPlan({
  baseReport,
  thresholdResult,
  selectionResult,
  fixDiffFiles = [],
}) {
  const summary = thresholdResult?.summary ?? extractBaseFailureSummary(baseReport);
  if (thresholdResult?.thresholdRule === 'timeout-rerun') {
    return {
      onlyCheckIds: [...summary.timeoutChecks],
      failedTestFiles: [],
      affectedTests: [],
      fixDiffFiles: [],
      sameSelection: true,
      explain: [
        `Decisión: ${thresholdResult.decision} (${thresholdResult.reason})`,
        `Tiempo agotado: se repite solo ${summary.timeoutChecks.join(', ')} con la misma selección del informe base.`,
      ],
    };
  }
  const onlyIds = new Set(summary.failedChecks.map((c) => c.id).filter(Boolean));
  const sel = selectionResult?.selection ?? {};

  const affectedUnit = [...(sel.backendUnit ?? []), ...(sel.frontend ?? []), ...(sel.shared ?? [])];
  const affectedIntegration = [...(sel.backendIntegration ?? [])];
  const failedTestFiles = [...summary.failedFiles];

  if (
    affectedUnit.length > 0 ||
    failedTestFiles.some((f) => /\.test\.tsx?$/.test(f) && !f.includes('.integration.'))
  ) {
    onlyIds.add('unit-tests');
  }
  if (
    affectedIntegration.length > 0 ||
    failedTestFiles.some((f) => f.includes('.integration.test.'))
  ) {
    onlyIds.add('integration-tests');
  }
  if (
    sel.e2e?.scope === 'full' ||
    sel.e2e?.scope === 'files' ||
    failedTestFiles.some((f) => f.endsWith('.spec.ts'))
  ) {
    onlyIds.add('e2e');
  }

  const normalizedFixFiles = fixDiffFiles.map(toPosix);
  const hasCodeChanges = normalizedFixFiles.some((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f));
  if (hasCodeChanges) {
    onlyIds.add('format');
    onlyIds.add('lint');
    onlyIds.add('typecheck');
  }

  return {
    onlyCheckIds: Array.from(onlyIds).sort(),
    failedTestFiles: Array.from(new Set(failedTestFiles)).sort(),
    affectedTests: Array.from(new Set([...affectedUnit, ...affectedIntegration])).sort(),
    fixDiffFiles: normalizedFixFiles,
    explain: [
      `Decisión: ${thresholdResult.decision} (${thresholdResult.reason})`,
      `Checks en --only: ${Array.from(onlyIds).sort().join(', ') || '(ninguno)'}`,
      `Pruebas fallidas previas: ${failedTestFiles.join(', ') || '(ninguna)'}`,
    ],
  };
}

/**
 * Construye el informe combinado de evidencia local (CA4, T-090-08).
 */
export function buildCombinedLocalReport({
  baseReport,
  rerunReport,
  declaredCauses = null,
  plan,
  fixCommits = [],
}) {
  const summary = extractBaseFailureSummary(baseReport);
  const overallStatus = rerunReport.overallStatus === 'ok' ? 'ok' : 'failed';

  return {
    ...rerunReport,
    combined: true,
    round: summary.round + 1,
    base: {
      headSha: baseReport.headSha,
      completedAt: baseReport.completedAt,
      failedChecks: summary.failedChecks.map((c) => c.id),
      failedFiles: summary.failedFiles,
      causes: declaredCauses ?? Math.max(1, summary.failedGroups.length),
    },
    rerun: {
      headSha: rerunReport.headSha,
      executed: plan.onlyCheckIds,
      reason: plan.explain?.[0] ?? 'Repetición dirigida',
      fixCommits,
    },
    overallStatus,
    exitCode: overallStatus === 'ok' ? 0 : 1,
  };
}

/**
 * Valida si un informe combinado es aceptado por `verify:pr:status --require local` (CA4).
 */
export function validateCombinedLocalEvidence(
  report,
  currentContext,
  fixCommitsBetweenBaseAndRerun = [],
) {
  const errors = [];
  if (!report?.combined || !report?.base || !report?.rerun) {
    return {
      valid: false,
      errors: ['El informe no contiene estructura combinada base/rerun válida.'],
    };
  }
  if (report.rerun.headSha !== currentContext.currentHeadSha) {
    errors.push(
      `La repetición dirigida corresponde a ${report.rerun.headSha}, pero HEAD es ${currentContext.currentHeadSha}.`,
    );
  }
  if (!currentContext.isTreeClean || !report.cleanWorkingTree) {
    errors.push('La evidencia combinada requiere árbol de trabajo limpio.');
  }
  const commitsToCheck =
    fixCommitsBetweenBaseAndRerun.length > 0
      ? fixCommitsBetweenBaseAndRerun
      : (report.rerun.fixCommits ?? []);
  const nonFix = commitsToCheck.filter((msg) => !FIX_COMMIT_RE.test(String(msg ?? '').trim()));
  if (nonFix.length > 0) {
    errors.push(
      'El diff entre el informe base y la repetición incluye commits que no son fix(...).',
    );
  }
  if (report.overallStatus !== 'ok') {
    errors.push('La repetición dirigida aún tiene fallos pendientes.');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Recolecta archivos y mensajes de commit entre `baseSha` y `HEAD`.
 */
export function collectFixDiffBetweenCommits(baseSha, root, exec = execFileSync) {
  const filesOut = exec('git', ['diff', '--name-only', `${baseSha}..HEAD`], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  const commitsOut = exec('git', ['log', '--format=%s', `${baseSha}..HEAD`], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  return {
    fixDiffFiles: filesOut ? filesOut.split(/\r?\n/).filter(Boolean).map(toPosix) : [],
    fixCommits: commitsOut ? commitsOut.split(/\r?\n/).filter(Boolean) : [],
  };
}
