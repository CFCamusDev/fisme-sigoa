#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolveBashPath } from './resolve-bash-path.mjs';
import { isGlobalTrigger, loadRules } from './affected/rules.mjs';
import { collectChangedFiles, runSelection } from './affected/select.mjs';
import { touchesImageOrPdfScope } from './image-scope.mjs';
import {
  POSTGRES_TEST_START_HINT,
  evaluateTestPostgresStatus,
  probeTestPostgres,
  resolveTestDatabaseUrl,
} from './postgres-test-probe.mjs';
import {
  buildCombinedLocalReport,
  buildRerunPlan,
  collectFixDiffBetweenCommits,
  evaluateRerunThreshold,
  parseRerunArgs,
  validateCombinedLocalEvidence,
} from './rerun-failed.mjs';
import {
  computePrismaMigrationsHash,
  planWorkspacePreparation,
  shouldSkipDisposableMigration,
} from './prep-cache.mjs';
import { writeFileList } from './vitest-file-list.mjs';

export {
  evaluateTestPostgresStatus,
  POSTGRES_TEST_START_HINT,
  probeTestPostgres,
  touchesImageOrPdfScope,
};

/**
 * Valida el nombre de la rama según convenciones institucionales (AGENTS §8.1).
 * Formato esperado: ^(feature|fix|bug|docs|refactor|test|chore)/HU-[0-9]{3}-[a-z0-9-]+$
 * @param {string} branchName
 * @returns {{ valid: boolean, hu?: string, error?: string }}
 */
export function validateBranchName(branchName) {
  if (!branchName || typeof branchName !== 'string') {
    return { valid: false, error: 'El nombre de rama no puede estar vacío.' };
  }

  const trimmed = branchName.trim();
  if (trimmed === 'main' || trimmed === 'develop') {
    return {
      valid: false,
      error: `La rama '${trimmed}' es una rama protegida. No se permite trabajar directamente sobre ella.`,
    };
  }

  // Ramas de release y hotfix (AGENTS §8.1): no pertenecen a una HU.
  if (/^(release|hotfix)\/[0-9]+\.[0-9]+\.[0-9]+$/.test(trimmed)) {
    return { valid: true };
  }

  const regex = /^(feature|fix|bug|docs|refactor|test|chore)\/(HU-[0-9]{3})-[a-z0-9-]+$/;
  const match = trimmed.match(regex);
  if (!match) {
    return {
      valid: false,
      error: `Rama '${trimmed}' inválida. Formato: tipo/HU-xxx-descripcion (tipos: feature, fix, bug, docs, refactor, test, chore).`,
    };
  }

  return {
    valid: true,
    hu: match[2],
  };
}

/**
 * Valida el título del Pull Request contra la convención institucional y la HU de la rama.
 * @param {string|undefined} title
 * @param {string} [branchHu]
 * @returns {{ valid: boolean, error?: string, skipped?: boolean, expectedFormat?: string }}
 */
export function validatePrTitle(title, branchHu) {
  const expectedFormat = 'tipo(módulo): HU-xxx descripción';
  if (!title || typeof title !== 'string' || title.trim() === '') {
    return {
      valid: true,
      skipped: true,
      expectedFormat,
    };
  }

  const trimmed = title.trim();
  const titleRegex =
    /^(feat|fix|docs|refactor|test|chore|perf|build|ci)\([a-z0-9-]+\):\s*(HU-[0-9]{3})\s+.+$/;
  const match = trimmed.match(titleRegex);

  if (!match) {
    return {
      valid: false,
      error: `Título '${trimmed}' con formato inválido. Formato esperado: ${expectedFormat}`,
    };
  }

  const titleHu = match[2];
  if (branchHu && titleHu !== branchHu) {
    return {
      valid: false,
      error: `La HU del título (${titleHu}) no coincide con la HU de la rama (${branchHu}).`,
    };
  }

  return { valid: true };
}

/**
 * Valida un mensaje de commit según AGENTS §8.2.
 * @param {string} rawMessage
 * @returns {{ valid: boolean, violations: string[] }}
 */
export function validateCommitMessage(rawMessage) {
  const violations = [];
  if (!rawMessage || typeof rawMessage !== 'string') {
    return { valid: false, violations: ['Mensaje de commit vacío.'] };
  }

  const message = rawMessage.trim();

  // 1. Debe incluir pie obligatorio Refs: HU-xxx, T-xxx-yy
  // Los commits de un release referencian su tarea: Refs: T-REL-010-01
  const refsRegex =
    /^Refs:\s*(?:HU-\d{3}(?:,\s*T-\d{3}-\d{2})+|T-REL-\d{3}-\d{2}(?:,\s*T-REL-\d{3}-\d{2})*)$/m;
  if (!refsRegex.test(message)) {
    violations.push('Falta el pie obligatorio de trazabilidad "Refs: HU-xxx, T-xxx-yy".');
  }

  // 2. Prohibido Co-Authored-By
  if (/co-authored-by/i.test(message)) {
    violations.push('Prohibido el uso de "Co-Authored-By" en mensajes de commit (AGENTS §8.2).');
  }

  // 3. Prohibido "Generated with"
  if (/generated\s+with/i.test(message)) {
    violations.push('Prohibido "Generated with" en mensajes de commit (AGENTS §8.2).');
  }

  // 4. Prohibido nombres de herramientas de IA
  const aiToolsRegex = /\b(claude|chatgpt|copilot|antigravity|cursor|gemini|deepseek)\b/i;
  if (aiToolsRegex.test(message)) {
    violations.push('Prohibido mencionar herramientas de IA en mensajes de commit (AGENTS §8.2).');
  }

  // 5. Prohibido emojis
  const emojiRegex = /\p{Extended_Pictographic}/u;
  if (emojiRegex.test(message)) {
    violations.push('Prohibido el uso de emojis en mensajes de commit (AGENTS §8.2).');
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

/**
 * Valida que los archivos modificados no incluyan archivos locales, secretos ni excluidos (AGENTS §6 y §11).
 * @param {string[]} fileList
 * @returns {{ valid: boolean, violations: string[] }}
 */
export function validateForbiddenFiles(fileList) {
  const violations = [];
  if (!Array.isArray(fileList)) {
    return { valid: true, violations: [] };
  }

  for (const rawPath of fileList) {
    const norm = rawPath.replace(/\\/g, '/').trim();
    if (!norm) continue;

    // Regla AGENTS §11: Archivos locales que nunca se suben
    if (norm === 'AGENTS.md' || norm.endsWith('/AGENTS.md')) {
      violations.push(`Archivo prohibido en commits: ${norm} (AGENTS §11).`);
      continue;
    }
    if (norm === 'CLAUDE.md' || norm.endsWith('/CLAUDE.md')) {
      violations.push(`Archivo prohibido en commits: ${norm} (AGENTS §11).`);
      continue;
    }
    if (norm.startsWith('.agents/') || norm.includes('/.agents/')) {
      violations.push(`Carpeta local prohibida en commits: ${norm} (AGENTS §11).`);
      continue;
    }
    if (norm.startsWith('.claude/') || norm.includes('/.claude/')) {
      violations.push(`Carpeta local prohibida en commits: ${norm} (AGENTS §11).`);
      continue;
    }
    if (norm.startsWith('docs/plans/') || norm.includes('/docs/plans/')) {
      violations.push(`Planes locales prohibidos en commits: ${norm} (AGENTS §11).`);
      continue;
    }
    if (norm.startsWith('docs/diseno/') || norm.includes('/docs/diseno/')) {
      violations.push(`Insumos de diseño prohibidos en commits: ${norm} (AGENTS §11).`);
      continue;
    }
    if (norm === 'docs/backlog.csv' || norm.endsWith('/docs/backlog.csv')) {
      violations.push(`Backlog local prohibido en commits: ${norm} (AGENTS §11).`);
      continue;
    }

    // Archivos .md en docs/: solo se permite docs/DEFINITION_OF_DONE.md
    if (/^docs\/.*\.md$/i.test(norm) && norm !== 'docs/DEFINITION_OF_DONE.md') {
      violations.push(
        `Archivos markdown en docs/ no se versionan salvo DEFINITION_OF_DONE.md: ${norm} (AGENTS §11).`,
      );
      continue;
    }

    // Regla AGENTS §6: Archivos de entorno (.env). Solo se permite .env.example
    const baseName = path.basename(norm);
    if (baseName.startsWith('.env') && !baseName.endsWith('.env.example')) {
      violations.push(`Archivo de entorno real prohibido en commits: ${norm} (AGENTS §6).`);
      continue;
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

/**
 * Construye el plan de verificaciones según el modo ('quick' | 'standard' | 'full').
 * @param {'quick'|'standard'|'full'} mode
 * @param {{ only?: string[], baseBranch?: string }} [options={}]
 * @returns {Array<{ id: string, name: string, group: string, command?: string, actionSuggestion?: string, timeoutMs?: number }>}
 */
export function buildExecutionPlan(mode, options = {}) {
  const plan = [];

  // 1. Grupo Convenciones (todos los modos)
  plan.push({
    id: 'branch-name',
    name: 'Nombre de la rama (AGENTS §8.1)',
    group: 'convenciones',
    actionSuggestion:
      'Renombra la rama siguiendo tipo/HU-xxx-descripcion (ej. feature/HU-002-logout-refresh).',
  });
  plan.push({
    id: 'commit-messages',
    name: 'Mensajes de commit (AGENTS §8.2)',
    group: 'convenciones',
    actionSuggestion:
      'Corrige los mensajes con git rebase -i asegurando Conventional Commits y pie Refs: HU-xxx, T-xxx-yy.',
  });
  plan.push({
    id: 'forbidden-files',
    name: 'Archivos prohibidos y secretos (AGENTS §6 y §11)',
    group: 'convenciones',
    actionSuggestion:
      'Elimina del commit archivos locales (AGENTS.md, plans, .env) o quítalos con git rm --cached.',
  });
  plan.push({
    id: 'public-safety',
    name: 'Seguridad de publicación (AGENTS §11)',
    group: 'convenciones',
    command: `node scripts/ci/check-public-safety.mjs --range ${options.baseBranch || 'origin/develop'}`,
    actionSuggestion:
      'Elimina rutas fuera de la lista permitida, archivos de datos/entorno o secretos detectados por check-public-safety.',
    timeoutMs: 30_000,
  });
  plan.push({
    id: 'branch-sync',
    name: 'Sincronía con rama base y sin conflictos',
    group: 'convenciones',
    actionSuggestion:
      'Ejecuta git fetch origin develop && git rebase origin/develop para sincronizar.',
  });

  if (mode === 'gate') {
    plan.push({
      id: 'e2e-map',
      name: 'Mapa spec–feature E2E (HU-090)',
      group: 'calidad',
      command: 'pnpm check:e2e-map',
      actionSuggestion:
        'Actualiza apps/frontend/e2e/spec-map.json para cubrir todo spec, feature, ruta y módulo.',
      timeoutMs: 30_000,
    });
    plan.push({
      id: 'format',
      name: 'Verificación de formato Prettier',
      group: 'calidad',
      command: 'pnpm format:check',
      actionSuggestion: 'Ejecuta pnpm format para corregir el estilo de formato.',
      timeoutMs: 180_000,
    });
    plan.push({
      id: 'lint',
      name: 'Linter y tokens de diseño',
      group: 'calidad',
      command: 'pnpm lint',
      actionSuggestion: 'Corrige los errores de ESLint o violaciones de tokens de diseño.',
      timeoutMs: 120_000,
    });
    plan.push({
      id: 'typecheck',
      name: 'Comprobación estática de tipos (TypeScript)',
      group: 'calidad',
      command: 'pnpm typecheck',
      parallelCommand: 'pnpm -r --if-present typecheck',
      actionSuggestion: 'Corrige los errores de tipos reportados por tsc.',
      timeoutMs: 120_000,
    });
    if (options.only && Array.isArray(options.only) && options.only.length > 0) {
      return plan.filter((p) => options.only.includes(p.id) || options.only.includes(p.group));
    }
    return plan;
  }

  // 2. Calidad rápida y seguridad
  plan.push({
    id: 'env-parity',
    name: 'Paridad de variables de entorno (AGENTS §6)',
    group: 'calidad',
    command: 'pnpm check:env-parity',
    actionSuggestion:
      'Declara las variables faltantes en .env.example, deploy/stack.env.example o apps/backend/.env.example.',
    timeoutMs: 30_000,
  });
  plan.push({
    id: 'windows-paths',
    name: 'Rutas de Windows en scripts y pruebas (AGENTS §9)',
    group: 'calidad',
    command: 'node scripts/ci/check-windows-paths.mjs',
    actionSuggestion:
      'Usa la API de Windows de node:path en lugar de las funciones por defecto en archivos que procesan rutas de Windows (AGENTS §9).',
    timeoutMs: 30_000,
  });
  plan.push({
    id: 'test-patterns',
    name: 'Patrones de pruebas de integración (AGENTS §9)',
    group: 'calidad',
    command: 'pnpm check:test-patterns',
    actionSuggestion:
      'Usa seedAuthorizationFast en lugar de seedAuthorization en las pruebas de integración (HU-078).',
    timeoutMs: 30_000,
  });
  plan.push({
    id: 'e2e-map',
    name: 'Mapa spec–feature E2E (HU-090)',
    group: 'calidad',
    command: 'pnpm check:e2e-map',
    actionSuggestion:
      'Actualiza apps/frontend/e2e/spec-map.json para cubrir todo spec, feature, ruta y módulo.',
    timeoutMs: 30_000,
  });
  plan.push({
    id: 'audit',
    name: 'Auditoría de dependencias (pnpm audit high/critical)',
    group: 'seguridad',
    command: 'pnpm audit --audit-level high',
    actionSuggestion: 'Actualiza o reemplaza dependencias con vulnerabilidades altas o críticas.',
    timeoutMs: 60_000,
  });
  plan.push({
    id: 'format',
    name: 'Verificación de formato Prettier',
    group: 'calidad',
    command: 'pnpm format:check',
    actionSuggestion: 'Ejecuta pnpm format para corregir el estilo de formato.',
    timeoutMs: 180_000,
  });
  plan.push({
    id: 'lint',
    name: 'Linter y tokens de diseño',
    group: 'calidad',
    command: 'pnpm lint',
    actionSuggestion: 'Corrige los errores de ESLint o violaciones de tokens de diseño.',
    timeoutMs: 120_000,
  });
  plan.push({
    id: 'depcruise',
    name: 'Arquitectura hexagonal (dependency-cruiser)',
    group: 'calidad',
    command: 'pnpm depcruise',
    actionSuggestion:
      'Respeta las fronteras de módulos (domain no importa infraestructura ni otros módulos).',
    timeoutMs: 60_000,
  });
  plan.push({
    id: 'typecheck',
    name: 'Comprobación estática de tipos (TypeScript)',
    group: 'calidad',
    command: 'pnpm typecheck',
    parallelCommand: 'pnpm -r --if-present typecheck',
    actionSuggestion: 'Corrige los errores de tipos reportados por tsc.',
    timeoutMs: 120_000,
  });
  plan.push({
    id: 'compose-config',
    name: 'Sintaxis y configuración de Docker Compose de producción',
    group: 'imagenes',
    command: 'docker compose --env-file deploy/stack.env.example -f docker-compose.prod.yml config',
    actionSuggestion:
      'Verifica las variables y sintaxis en docker-compose.prod.yml y deploy/stack.env.example.',
    timeoutMs: 60_000,
  });
  plan.push({
    id: 'compose-hardening',
    name: 'Endurecimiento de Docker Compose de producción',
    group: 'imagenes',
    command:
      'docker compose --env-file deploy/stack.env.example -f docker-compose.prod.yml config --format json | node scripts/ci/verify-compose-hardening.mjs',
    actionSuggestion:
      'Corrige el seccomp, no-new-privileges o límites de recursos en docker-compose.prod.yml.',
    timeoutMs: 60_000,
  });

  // 3. Pasos adicionales para standard y full
  if (mode === 'standard' || mode === 'full') {
    plan.push({
      id: 'lockfile-consistency',
      name: 'Consistencia del lockfile (pnpm install --frozen-lockfile --lockfile-only)',
      group: 'calidad',
      command: 'pnpm install --frozen-lockfile --lockfile-only',
      actionSuggestion: 'Ejecuta pnpm install localmente para actualizar pnpm-lock.yaml.',
      timeoutMs: 60_000,
    });
    plan.push({
      id: 'disposable-db',
      name: 'Base de datos desechable y migraciones desde cero',
      group: 'calidad',
      command: 'pnpm --filter backend exec prisma migrate deploy',
      // En la ejecución por grupos la base se clona de la plantilla ya migrada: aquí solo se comprueba.
      parallelCommand: 'pnpm --filter backend exec prisma migrate status',
      actionSuggestion: 'Revisa las migraciones de Prisma en prisma/migrations/.',
      timeoutMs: 120_000,
    });
    plan.push({
      id: 'integration-tests',
      name: 'Pruebas de integración con PostgreSQL real',
      group: 'calidad',
      command: 'pnpm --filter backend test:integration',
      actionSuggestion: 'Verifica la conectividad a PostgreSQL y corrige los tests de integración.',
      timeoutMs: 600_000,
    });
    plan.push({
      id: 'test-coverage',
      name: 'Pruebas unitarias con cobertura >= 80%',
      group: 'calidad',
      command: 'pnpm test:coverage',
      parallelCommand: 'pnpm -r --workspace-concurrency=1 --if-present test:coverage',
      actionSuggestion: 'Añade pruebas para alcanzar el umbral mínimo del 80% de cobertura.',
      timeoutMs: 300_000,
    });
    plan.push({
      id: 'build',
      name: 'Compilación y empaquetado de artefactos',
      group: 'calidad',
      command: 'pnpm build',
      parallelCommand: 'pnpm --filter backend --filter frontend --if-present build',
      actionSuggestion: 'Corrige los errores de compilación en vite build o tsc build.',
      timeoutMs: 180_000,
    });
  }

  // 4. Pasos para modo local (HU-088: puerta local rápida sin imágenes, cobertura global ni repetición)
  if (mode === 'local') {
    plan.push({
      id: 'unit-tests',
      name: 'Pruebas unitarias afectadas (sin cobertura global)',
      group: 'calidad',
      command: 'pnpm test:fast',
      actionSuggestion: 'Corrige las pruebas unitarias fallidas en backend, frontend o shared.',
      timeoutMs: 180_000,
    });
    plan.push({
      id: 'disposable-db',
      name: 'Base de datos desechable y migraciones desde cero',
      group: 'calidad',
      command: 'pnpm --filter backend exec prisma migrate deploy',
      parallelCommand: 'pnpm --filter backend exec prisma migrate status',
      actionSuggestion: 'Revisa las migraciones de Prisma en prisma/migrations/.',
      timeoutMs: 120_000,
    });
    plan.push({
      id: 'integration-tests',
      name: 'Pruebas de integración con PostgreSQL real',
      group: 'calidad',
      command: 'pnpm --filter backend test:integration',
      actionSuggestion: 'Verifica la conectividad a PostgreSQL y corrige los tests de integración.',
      timeoutMs: 600_000,
    });
    plan.push({
      id: 'e2e',
      name: 'Pruebas end-to-end con Playwright',
      group: 'e2e',
      command: 'pnpm test:e2e',
      parallelCommand: 'pnpm --filter frontend test:e2e',
      actionSuggestion: 'Revisa las pruebas Playwright en apps/frontend/e2e/.',
      timeoutMs: 600_000,
    });
    // En modo local se omiten pasos de imágenes (compose-config, compose-hardening) y auditoría remota.
    const filtered = plan.filter((p) => p.group !== 'imagenes' && p.id !== 'audit');
    if (options.only && Array.isArray(options.only) && options.only.length > 0) {
      return filtered.filter((p) => options.only.includes(p.id) || options.only.includes(p.group));
    }
    return filtered;
  }

  // 4. Pasos adicionales exclusivos para full
  if (mode === 'full') {
    plan.push({
      id: 'pdf-stability',
      name: 'Estabilidad de PDF con Chromium real (3 pasadas)',
      group: 'calidad',
      command: 'pnpm --filter backend exec vitest run --project integration src/shared/pdf',
      actionSuggestion: 'Verifica el arranque de Chromium y timeouts de Puppeteer.',
      timeoutMs: 180_000,
    });
    plan.push({
      id: 'e2e',
      name: 'Pruebas end-to-end con Playwright',
      group: 'e2e',
      command: 'pnpm test:e2e',
      parallelCommand: 'pnpm --filter frontend test:e2e',
      actionSuggestion: 'Revisa los reportes en apps/frontend/test-results/.',
      timeoutMs: 900_000,
    });
    plan.push({
      id: 'docker-smoke',
      name: 'Pruebas de humo de imágenes Docker y tipografía',
      group: 'imagenes',
      command: 'bash scripts/ci/smoke-image.sh',
      script: 'scripts/ci/smoke-image.sh',
      args: [],
      actionSuggestion:
        'Asegúrate de que el demonio de Docker esté corriendo y las imágenes compilen.',
      timeoutMs: 600_000,
    });
    plan.push({
      id: 'fresh-deploy',
      name: 'Prueba de despliegue desde cero (migrate, seed y primer administrador)',
      group: 'imagenes',
      command: 'bash scripts/ci/smoke-fresh-deploy.sh',
      script: 'scripts/ci/smoke-fresh-deploy.sh',
      args: [],
      actionSuggestion:
        'Revisa los registros de migrate y de backend que imprime la prueba; confirma que Docker está corriendo.',
      timeoutMs: 900_000,
    });
  }

  // Filtro si se especificó options.only
  if (Array.isArray(options.only) && options.only.length > 0) {
    const onlySet = new Set(options.only);
    return plan.filter((check) => onlySet.has(check.id));
  }

  return plan;
}

/**
 * Calcula el estado global y código de salida según el resultado de los checks y el modo.
 * @param {Array<{ id: string, status: 'ok'|'failed'|'omitted' }>} checks
 * @param {'quick'|'standard'|'full'} mode
 * @returns {{ overallStatus: 'ok'|'failed'|'omitted', exitCode: 0|1|2 }}
 */
export function computeOverallStatus(checks, mode) {
  const hasFailures = checks.some((c) => c.status === 'failed');
  if (hasFailures) {
    return { overallStatus: 'failed', exitCode: 1 };
  }

  // Lo omitido por alcance (HU-078, D5) no bloquea: el informe lo lista, pero no cambia el resultado.
  const hasOmitted = checks.some((c) => c.status === 'omitted' && !c.skippedByScope);
  if (hasOmitted) {
    // En modo quick o gate, los omitidos se tratan como advertencia no bloqueante
    if (mode === 'quick' || mode === 'gate') {
      return { overallStatus: 'ok', exitCode: 0 };
    }
    return { overallStatus: 'omitted', exitCode: 2 };
  }

  return { overallStatus: 'ok', exitCode: 0 };
}

/**
 * Valida el contenido de perf-budget.json (HU-078, D7). Un archivo inválido produce una advertencia,
 * nunca un error: los presupuestos son informativos.
 * @param {string | null | undefined} jsonText
 * @returns {{ budget: { groups: Record<string, number>, total: Record<string, number> } | null, warning?: string }}
 */
export function parsePerfBudget(jsonText) {
  if (jsonText === null || jsonText === undefined) {
    return {
      budget: null,
      warning: 'No se encontró scripts/ci/perf-budget.json; se omiten los presupuestos.',
    };
  }
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return {
      budget: null,
      warning: 'scripts/ci/perf-budget.json no es JSON válido; se omiten los presupuestos.',
    };
  }
  const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const isBudgetMap = (value) =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0 &&
    Object.values(value).every(isPositive);
  if (!data || !isBudgetMap(data.groups) || !isBudgetMap(data.total)) {
    return {
      budget: null,
      warning:
        'scripts/ci/perf-budget.json tiene una forma inválida (groups y total deben ser mapas de segundos positivos); se omiten los presupuestos.',
    };
  }
  if (data.affected !== undefined) {
    if (
      !data.affected ||
      typeof data.affected !== 'object' ||
      !isBudgetMap(data.affected.groups) ||
      !isBudgetMap(data.affected.total)
    ) {
      return {
        budget: null,
        warning:
          'scripts/ci/perf-budget.json tiene una sección affected inválida (groups y total deben ser mapas de segundos positivos); se omiten los presupuestos.',
      };
    }
    const result = {
      budget: {
        groups: data.groups,
        total: data.total,
        affected: { groups: data.affected.groups, total: data.affected.total },
      },
    };
    if (data.local && isBudgetMap(data.local.groups) && isBudgetMap(data.local.total)) {
      result.budget.local = { groups: data.local.groups, total: data.local.total };
    }
    return result;
  }
  const result = { budget: { groups: data.groups, total: data.total } };
  if (data.local && isBudgetMap(data.local.groups) && isBudgetMap(data.local.total)) {
    result.budget.local = { groups: data.local.groups, total: data.local.total };
  }
  return result;
}

/**
 * Selecciona el presupuesto de grupos y totales según el modo (`local`, `affected` o `all`).
 */
export function resolveBudgetForScope(budget, scopeMode, mode) {
  if (mode === 'local' && budget?.local) {
    return budget.local;
  }
  if (scopeMode === 'affected' && budget?.affected) {
    return budget.affected;
  }
  return budget;
}

/**
 * Calcula los tiempos por grupo contra sus presupuestos. Solo informa: no cambia el estado global.
 * Con --repeat-scope all el presupuesto de integración y E2E se multiplica por las pasadas.
 * @param {Array<{ parallelGroup?: string, durationMs?: number }>} checks
 * @param {{ groups: Record<string, number>, total: Record<string, number>, affected?: { groups: Record<string, number>, total: Record<string, number> } } | null} budget
 * @param {{ mode: string, repeat?: number, repeatScope?: string, scopeMode?: string, totalDurationMs?: number }} options
 */
export function computeTimings(checks, budget, options) {
  const activeBudget = resolveBudgetForScope(budget, options.scopeMode, options.mode);
  const repeat = options.repeat || 1;
  const scaled = new Set(['integracion', 'e2e']);
  const byGroup = new Map();
  for (const check of checks) {
    if (!check.parallelGroup) continue;
    byGroup.set(
      check.parallelGroup,
      (byGroup.get(check.parallelGroup) || 0) + (check.durationMs || 0),
    );
  }

  const warnings = [];
  const groups = PARALLEL_GROUP_ORDER.filter((id) => byGroup.has(id)).map((id) => {
    const durationMs = byGroup.get(id);
    const seconds = activeBudget?.groups[id];
    const factor = options.repeatScope === 'all' && scaled.has(id) ? repeat : 1;
    const budgetMs = seconds ? seconds * 1000 * factor : null;
    const exceededBudget = budgetMs !== null && durationMs > budgetMs;
    if (exceededBudget) {
      warnings.push(
        `El grupo '${id}' tardó ${(durationMs / 1000).toFixed(1)}s y su presupuesto es ${(budgetMs / 1000).toFixed(0)}s.`,
      );
    }
    return { id, durationMs, budgetMs, exceededBudget };
  });

  const totalSeconds = activeBudget?.total[options.mode];
  const totalBudgetMs = totalSeconds ? totalSeconds * 1000 : null;
  const totalDurationMs = options.totalDurationMs ?? null;
  const exceededTotal =
    totalBudgetMs !== null && totalDurationMs !== null && totalDurationMs > totalBudgetMs;
  if (exceededTotal) {
    warnings.push(
      `El modo '${options.mode}' tardó ${(totalDurationMs / 1000).toFixed(1)}s y su presupuesto es ${(totalBudgetMs / 1000).toFixed(0)}s.`,
    );
  }
  return { groups, totalBudgetMs, totalDurationMs, exceededTotal, warnings };
}

/**
 * Construye el objeto JSON para last-report.json.
 * @param {Object} data
 * @returns {Object}
 */
export function createReportJson(data) {
  const { overallStatus, exitCode } = computeOverallStatus(data.checks || [], data.mode);
  return {
    version: '1.0.0',
    branch: data.branch,
    headSha: data.headSha,
    baseSha: data.baseSha,
    mode: data.mode,
    clean: Boolean(data.clean),
    repeat: data.repeat || 1,
    jobs: data.jobs || 1,
    parallel: (data.jobs || 1) > 1,
    repeatScope: data.repeatScope || 'all',
    repeatedTests: data.repeatedTests || [],
    scope: data.scope || null,
    timings: data.timings || null,
    timeWarnings: data.timings?.warnings || [],
    ...(data.testDatabase ? { testDatabase: data.testDatabase } : {}),
    cleanWorkingTree: Boolean(data.cleanWorkingTree),
    startedAt: data.startedAt,
    completedAt: data.completedAt,
    overallStatus,
    exitCode,
    checks: data.checks || [],
  };
}

/**
 * Línea legible con los campos de Vitest de un paso (HU-094).
 * @param {{ files: number, workers: number | null, vitestDurationMs: number, processDurationMs: number, dbPrepMs: number | null }} vitest
 */
export function formatVitestLine(vitest) {
  const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
  const parts = [`${vitest.files} archivos`];
  if (vitest.workers !== null && vitest.workers !== undefined) {
    parts.push(`${vitest.workers} workers`);
  }
  parts.push(`vitest ${seconds(vitest.vitestDurationMs)}`);
  parts.push(`proceso ${seconds(vitest.processDurationMs)}`);
  if (vitest.dbPrepMs !== null && vitest.dbPrepMs !== undefined) {
    parts.push(`bases ${seconds(vitest.dbPrepMs)}`);
  }
  return `Vitest: ${parts.join(' · ')}`;
}

function formatActiveScopes(scopes) {
  if (!scopes || typeof scopes !== 'object') return [];
  const labels = [];
  if (scopes.staticFull) labels.push('estáticas completas');
  if (scopes.deploy) labels.push('imágenes y despliegue');
  if (scopes.frontend) labels.push('frontend');
  if (scopes.workflows) labels.push('workflows');
  if (scopes.prismaTypes) labels.push('tipos de Prisma');
  return labels;
}

/**
 * Formatea una tabla amigable para terminal con los resultados.
 * @param {Object} report
 * @returns {string}
 */
export function formatReportTable(report) {
  const lines = [];
  lines.push('');
  lines.push('======================================================================');
  lines.push(` REPORTE DE VERIFICACIÓN LOCAL DE PR (Modo: ${report.mode})`);
  lines.push(` Rama: ${report.branch} | Commit: ${report.headSha}`);
  if (report.scope) {
    const scopeLabel = report.scope.mode === 'affected' ? 'afectadas' : 'todo';
    const counts =
      typeof report.scope.selected === 'number' && typeof report.scope.total === 'number'
        ? ` · seleccionadas ${report.scope.selected} de ${report.scope.total}`
        : '';
    const reasonText = report.scope.reason ? ` (${report.scope.reason})` : '';
    lines.push(` Alcance: ${scopeLabel}${counts}${reasonText}`);
    const activeScopes = formatActiveScopes(report.scope.scopes);
    if (activeScopes.length > 0) {
      lines.push(` Alcances activos: ${activeScopes.join(', ')}`);
    }
    if (report.scope.e2e) {
      if (report.scope.e2e.scope === 'files') {
        lines.push(` E2E: ${report.scope.e2e.reason}`);
      } else if (report.scope.e2e.scope === 'full') {
        lines.push(` E2E completo: ${report.scope.e2e.reason || 'ejecución completa'}`);
      }
    }
  }
  if (report.testDatabase) {
    lines.push(` Base de pruebas: fsync=${report.testDatabase.fsync}`);
    if (report.testDatabase.warning) {
      lines.push(` Aviso BD pruebas: ${report.testDatabase.warning}`);
    }
  }
  lines.push('======================================================================');

  for (const check of report.checks) {
    let icon = '✔';
    if (check.status === 'failed') icon = '✖';
    else if (check.status === 'omitted') icon = '⚠';

    const dur = check.durationMs !== undefined ? `(${(check.durationMs / 1000).toFixed(1)}s)` : '';
    lines.push(` ${icon} [${check.status.toUpperCase()}] ${check.name} ${dur}`);
    if (check.vitest) {
      lines.push(`     ${formatVitestLine(check.vitest)}`);
    }
    if (check.reason) {
      lines.push(`     Motivo: ${check.reason}`);
    }
    if (check.error) {
      lines.push(`     Error: ${check.error}`);
    }
    if (check.actionSuggestion && check.status === 'failed') {
      lines.push(`     👉 Acción sugerida: ${check.actionSuggestion}`);
    }
  }

  const timeWarnings = report.timeWarnings || [];
  if (timeWarnings.length > 0) {
    lines.push('----------------------------------------------------------------------');
    lines.push(' Advertencias de tiempo (no afectan el resultado)');
    for (const warning of timeWarnings) {
      lines.push(`  ⚠ ${warning}`);
    }
  }

  lines.push('----------------------------------------------------------------------');
  lines.push(
    ` Resultado global: ${report.overallStatus.toUpperCase()} (Código: ${report.exitCode})`,
  );
  lines.push('======================================================================');
  lines.push('');

  return lines.join('\n');
}

/**
 * Genera un nombre aleatorio para una base de datos desechable de pruebas.
 * Formato: sigoa_verify_<8 hex>_test
 * @returns {string}
 */
export function generateDisposableDbName() {
  const hex = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  return `sigoa_verify_${hex}_test`;
}

/**
 * Verifica si es seguro eliminar una base de datos.
 * Únicamente devuelve true si coincide con el patrón estricto de base desechable sigoa_verify_<8 hex>_test.
 * Rechaza explícitamente bases de datos reales o persistentes como sigoa_dev o sigoa_test.
 * @param {string} dbName
 * @returns {boolean}
 */
export function isSafeToDropDatabase(dbName) {
  if (!dbName || typeof dbName !== 'string') return false;
  // También las bases derivadas por la integración paralela: plantilla (_tpl) y workers (_wN).
  return /^sigoa_verify_[0-9a-f]{8}(_tpl|_w[0-9]+)?_test$/.test(dbName.trim());
}

/**
 * Construye el entorno de ejecución limpio con únicamente las variables requeridas por el CI.
 * @param {string} disposableDbUrl
 * @param {NodeJS.ProcessEnv} [baseEnv={}]
 * @returns {NodeJS.ProcessEnv}
 */
export function buildCleanEnvironment(disposableDbUrl, baseEnv = process.env) {
  const allowedSystemVars = [
    'PATH',
    'Path',
    'SYSTEMROOT',
    'SystemRoot',
    'WINDIR',
    'windir',
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'TMP',
    'TEMP',
    'SHELL',
    'TERM',
  ];

  const env = {};
  for (const key of allowedSystemVars) {
    if (baseEnv[key] !== undefined) {
      env[key] = baseEnv[key];
    }
  }

  // Variables oficiales del CI (workflow pr-checks.yml)
  env.DATABASE_URL = disposableDbUrl;
  env.NODE_ENV = 'test';
  env.CI = 'true';
  env.SIGOA_NO_CACHE = '1';

  return env;
}

/**
 * Comprueba si el árbol de trabajo está limpio para la ejecución en modo --clean.
 * @param {string} statusOutput
 * @returns {{ isClean: boolean, warning?: string }}
 */
export function checkCleanWorkingTree(statusOutput) {
  if (!statusOutput || statusOutput.trim() === '') {
    return { isClean: true };
  }

  return {
    isClean: false,
    warning:
      'El árbol de trabajo tiene cambios sin confirmar. En modo --clean solo se verificará el commit HEAD actual.',
  };
}

/**
 * Marca como omitidos los pasos que requieren base de datos si PostgreSQL no está disponible.
 * @param {Array<{ id: string, name: string, status?: string, reason?: string }>} checks
 * @param {string} reason
 * @returns {Array<{ id: string, name: string, status: string, reason?: string }>}
 */
export function markDatabaseStepsOmitted(checks, reason) {
  const dbStepIds = new Set(['disposable-db', 'integration-tests', 'pdf-stability']);
  return checks.map((check) => {
    if (dbStepIds.has(check.id)) {
      return {
        ...check,
        status: 'omitted',
        reason,
      };
    }
    return check;
  });
}

/** Pasos que se pueden omitir por alcance cuando el diff no toca sus archivos (HU-078, D4). */
export const SCOPE_SKIPPABLE_STEP_IDS = ['docker-smoke', 'pdf-stability', 'fresh-deploy'];

/** Motivo que se registra en el informe para lo omitido por alcance. */
export const SCOPE_SKIP_REASON = 'omitido por alcance';

/**
 * Decide qué pasos se omiten por alcance. Nunca omite en el CI ni con --force-all, ni cuando no se
 * pudo calcular el diff (changedFiles null o indefinido): ante la duda se ejecuta todo.
 * @param {string[] | null | undefined} changedFiles
 * @param {{ ci?: boolean, forceAll?: boolean }} [options]
 * @returns {{ skipIds: string[], reason: string }}
 */
export function decideScopeSkips(changedFiles, options = {}) {
  if (options.ci || options.forceAll || !Array.isArray(changedFiles)) {
    return { skipIds: [], reason: SCOPE_SKIP_REASON };
  }
  const touches = changedFiles
    .map((file) => file.trim().replace(/\\/g, '/'))
    .filter(Boolean)
    .some(touchesImageOrPdfScope);
  return { skipIds: touches ? [] : [...SCOPE_SKIPPABLE_STEP_IDS], reason: SCOPE_SKIP_REASON };
}

export const MAX_COMMAND_LENGTH = 6000;

function stripPackagePrefix(files, prefix) {
  return files.map((file) => (file.startsWith(prefix) ? file.slice(prefix.length) : file));
}

function buildVitestScopedCommand(filter, extraArgs, relFiles, maxLen, packageDir) {
  const base = [`pnpm --filter ${filter} exec vitest run`, ...extraArgs].join(' ');
  const args = [base, ...relFiles.map((f) => `"${f}"`)];
  const cmd = args.join(' ');
  if (cmd.length > maxLen) {
    return {
      command: base,
      tooLong: true,
      fileList: { files: relFiles, packageDir },
    };
  }
  return { command: cmd, tooLong: false };
}

const STATIC_PACKAGES = [
  { id: 'shared', filter: '@sigoa/shared', prefix: 'packages/shared/' },
  { id: 'backend', filter: 'backend', prefix: 'apps/backend/' },
  { id: 'frontend', filter: 'frontend', prefix: 'apps/frontend/' },
];

/**
 * Agrupa rutas en tandas para no superar `maxLen` en la línea de comandos.
 * @param {string[]} files
 * @param {string} baseCommand
 * @param {number} [maxLen=MAX_COMMAND_LENGTH]
 * @returns {string[]}
 */
export function batchChangedFiles(files, baseCommand, maxLen = MAX_COMMAND_LENGTH) {
  if (!files || files.length === 0) return [];
  const commands = [];
  let current = baseCommand;

  for (const file of files) {
    const quoted = `"${file}"`;
    if (current !== baseCommand && current.length + 1 + quoted.length > maxLen) {
      commands.push(current);
      current = `${baseCommand} ${quoted}`;
    } else {
      current = `${current} ${quoted}`;
    }
  }
  if (current !== baseCommand) {
    commands.push(current);
  }
  return commands;
}

function groupPackageFiles(changedFiles, extRegex) {
  const byPkg = { shared: [], backend: [], frontend: [] };
  for (const raw of changedFiles || []) {
    const file = raw.trim().replace(/\\/g, '/');
    if (!file || !extRegex.test(file)) continue;
    for (const pkg of STATIC_PACKAGES) {
      if (file.startsWith(`${pkg.prefix}src/`)) {
        byPkg[pkg.id].push(file.slice(pkg.prefix.length));
        break;
      }
    }
  }
  for (const key of Object.keys(byPkg)) {
    byPkg[key].sort();
  }
  return byPkg;
}

/**
 * Construye comandos de Prettier solo sobre archivos cambiados por paquete.
 */
export function buildScopedFormatCommand(changedFiles, maxLen = MAX_COMMAND_LENGTH) {
  const byPkg = groupPackageFiles(changedFiles, /\.(ts|tsx|json)$/);
  const cmds = [];
  for (const pkg of STATIC_PACKAGES) {
    const files = byPkg[pkg.id];
    if (files.length === 0) continue;
    cmds.push(
      ...batchChangedFiles(files, `pnpm --filter ${pkg.filter} exec prettier --check`, maxLen),
    );
  }
  return cmds.length > 0 ? cmds.join(' && ') : null;
}

/**
 * Construye comandos de ESLint con caché solo sobre archivos `.ts`/`.tsx` cambiados.
 * Incluye `check-design-tokens.mjs` solo si cambió `apps/frontend/src/`.
 */
export function buildScopedLintCommand(changedFiles, maxLen = MAX_COMMAND_LENGTH) {
  const byPkg = groupPackageFiles(changedFiles, /\.(ts|tsx)$/);
  const cmds = [];
  for (const pkg of STATIC_PACKAGES) {
    const files = byPkg[pkg.id];
    if (files.length === 0) continue;
    const cacheFile = `../../node_modules/.cache/sigoa-affected/${pkg.id}.eslintcache`;
    cmds.push(
      ...batchChangedFiles(
        files,
        `pnpm --filter ${pkg.filter} exec eslint --cache --cache-location "${cacheFile}"`,
        maxLen,
      ),
    );
  }
  if (byPkg.frontend.length > 0) {
    cmds.push('pnpm --filter frontend exec node scripts/check-design-tokens.mjs');
  }
  return cmds.length > 0 ? cmds.join(' && ') : null;
}

/**
 * Construye comandos `tsc --noEmit --incremental` para paquetes afectados.
 * Si cambió `packages/shared`, comprueba los tres paquetes.
 */
export function buildScopedTypecheckCommand(changedFiles) {
  const byPkg = groupPackageFiles(changedFiles, /\.(ts|tsx)$/);
  const targets = new Set();
  if (byPkg.shared.length > 0) {
    targets.add('shared');
    targets.add('backend');
    targets.add('frontend');
  } else {
    if (byPkg.backend.length > 0) targets.add('backend');
    if (byPkg.frontend.length > 0) targets.add('frontend');
  }

  if (targets.size === 0) return null;

  const cmds = [];
  for (const pkg of STATIC_PACKAGES) {
    if (!targets.has(pkg.id)) continue;
    const tsBuildInfo = `../../node_modules/.cache/sigoa-affected/${pkg.id}.tsbuildinfo`;
    cmds.push(
      `pnpm --filter ${pkg.filter} exec tsc --noEmit --incremental --tsBuildInfoFile "${tsBuildInfo}"`,
    );
  }
  return cmds.join(' && ');
}

function touchesAppOrPackageCode(changedFiles, selectionResult) {
  if (selectionResult?.scopes?.frontend || selectionResult?.scopes?.prismaTypes) return true;
  if (selectionResult?.explain?.some((item) => item?.kind === 'dependency')) return true;
  const testRegex = /\.(test|spec)\.(ts|tsx|mjs|js)$/;
  return (changedFiles || []).some((raw) => {
    const file = raw.trim().replace(/\\/g, '/');
    if (!file) return false;
    if (!file.startsWith('apps/') && !file.startsWith('packages/')) return false;
    if (file.startsWith('apps/frontend/e2e/')) return false;
    if (testRegex.test(file)) return false;
    const baseName = file.slice(file.lastIndexOf('/') + 1);
    if (
      baseName.startsWith('Dockerfile') ||
      baseName === '.prettierignore' ||
      baseName.startsWith('.env') ||
      baseName === 'package.json' ||
      file === 'apps/frontend/nginx.conf' ||
      file === 'apps/frontend/security-headers.conf'
    ) {
      return false;
    }
    return true;
  });
}

const BACKEND_COVERAGE_INCLUDE_REGEX =
  /^apps\/backend\/(src\/modules\/[^/]+\/(?:domain|application)\/.+\.ts)$/;
const BACKEND_COVERAGE_EXCLUDE_REGEX =
  /(?:\.(?:test|spec|integration\.test)\.ts$|\/index\.ts$|\.d\.ts$|\/domain\/ports\/)/;

/**
 * Devuelve los archivos cambiados cubiertos por la configuración de cobertura del backend
 * (`modules/<m>/domain` y `application`), con rutas relativas a `apps/backend/`.
 * @param {string[]} changedFiles
 * @returns {string[]}
 */
export function getBackendCoverageTargets(changedFiles) {
  const targets = new Set();
  for (const raw of changedFiles || []) {
    const file = raw.trim().replace(/\\/g, '/');
    const match = file.match(BACKEND_COVERAGE_INCLUDE_REGEX);
    if (!match) continue;
    if (BACKEND_COVERAGE_EXCLUDE_REGEX.test(file)) continue;
    targets.add(match[1]);
  }
  return Array.from(targets).sort();
}

/**
 * Construye el comando de cobertura acotado para el backend sobre los archivos cambiados.
 * @param {string[]} coverageTargets
 * @param {string[]} backendUnitFiles
 * @param {number} [maxLen=MAX_COMMAND_LENGTH]
 * @returns {{ command: string, tooLong: boolean } | null}
 */
export function buildScopedBackendCoverageCommand(
  coverageTargets,
  backendUnitFiles,
  maxLen = MAX_COMMAND_LENGTH,
) {
  if (!coverageTargets || coverageTargets.length === 0) {
    return null;
  }
  if (!backendUnitFiles || backendUnitFiles.length === 0) {
    return { command: 'pnpm --filter backend test:coverage', tooLong: false };
  }
  const includeFlags = coverageTargets.map((t) => `--coverage.include="${t}"`);
  const args = [
    'pnpm --filter backend exec vitest run --project unit --coverage',
    ...includeFlags,
    ...backendUnitFiles.map((f) => `"${f}"`),
  ];
  const cmd = args.join(' ');
  if (cmd.length > maxLen) {
    return {
      command: 'pnpm --filter backend exec vitest run --project unit --coverage',
      tooLong: true,
      fileList: {
        files: backendUnitFiles,
        coverageInclude: coverageTargets,
        packageDir: 'apps/backend',
      },
    };
  }
  return { command: cmd, tooLong: false };
}

/**
 * Construye el resumen de alcance para el informe `last-report.json`.
 */
export function buildScopeSummary(selectionResult, options = {}) {
  const forced = Boolean(options.ci || options.forceAll);
  if (forced || !selectionResult || selectionResult.mode === 'all') {
    const totals = selectionResult?.totals ?? {};
    const total =
      (totals.backendUnit?.total ?? 0) +
      (totals.backendIntegration?.total ?? 0) +
      (totals.frontend?.total ?? 0) +
      (totals.shared?.total ?? 0);
    return {
      mode: 'all',
      reason: options.forceAll
        ? 'Ejecución completa solicitada con --force-all'
        : options.ci
          ? 'Ejecución completa obligatoria en CI'
          : (selectionResult?.reason ?? 'Ejecución completa'),
      allReason: options.forceAll || options.ci ? null : (selectionResult?.allReason ?? null),
      scopes: selectionResult?.scopes ?? null,
      selected: total,
      total,
      e2e: selectionResult?.selection?.e2e ?? { scope: 'full', reason: 'Ejecución completa' },
      forced,
    };
  }

  const t = selectionResult.totals ?? {};
  const selected =
    (t.backendUnit?.selected ?? 0) +
    (t.backendIntegration?.selected ?? 0) +
    (t.frontend?.selected ?? 0) +
    (t.shared?.selected ?? 0);
  const total =
    (t.backendUnit?.total ?? 0) +
    (t.backendIntegration?.total ?? 0) +
    (t.frontend?.total ?? 0) +
    (t.shared?.total ?? 0);

  return {
    mode: 'affected',
    reason: selectionResult.reason,
    allReason: null,
    scopes: selectionResult.scopes ?? null,
    selected,
    total,
    e2e: selectionResult.selection?.e2e ?? { scope: 'none', reason: 'Sin cambios que afecten E2E' },
    forced: false,
  };
}

/**
 * Aplica la selección del motor sobre los pasos de `buildExecutionPlan` sin alterar los comandos base.
 * Agrega `scopedCommand`, `skippedByScope` y `scopeReason`.
 * @param {Array<Record<string, any>>} plan
 * @param {Record<string, any> | null | undefined} selectionResult
 * @param {{ ci?: boolean, forceAll?: boolean, changedFiles?: string[] | null, maxCommandLength?: number }} [options]
 */
export function applyScopeToPlan(plan, selectionResult, options = {}) {
  const maxLen = options.maxCommandLength ?? MAX_COMMAND_LENGTH;
  if (options.ci || options.forceAll || !selectionResult || selectionResult.mode === 'all') {
    return plan;
  }

  const sel = selectionResult.selection ?? {};
  const selScopes = selectionResult.scopes ?? {};
  const changedFiles = Array.isArray(options.changedFiles) ? options.changedFiles : [];
  const imageSkipDecision = decideScopeSkips(changedFiles, {
    ci: options.ci,
    forceAll: options.forceAll,
  });
  const imageSkipSet = new Set(imageSkipDecision.skipIds);

  return plan.map((step) => {
    if (step.id === 'format') {
      if (selScopes.staticFull || selScopes.workflows) {
        return {
          ...step,
          scopeReason:
            'Configuración estática o de workflows modificada; formato verificado sobre todo el repositorio.',
        };
      }
      const cmd = buildScopedFormatCommand(changedFiles, maxLen);
      if (!cmd) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin archivos aplicables cambiados para formato.',
        };
      }
      if (cmd.length > maxLen) {
        return {
          ...step,
          scopeReason: 'Demasiados archivos cambiados para línea de comandos; formato global.',
        };
      }
      return {
        ...step,
        scopedCommand: cmd,
        scopeReason: 'Formato verificado solo sobre archivos cambiados.',
      };
    }

    if (step.id === 'lint') {
      if (selScopes.staticFull || selScopes.workflows) {
        return {
          ...step,
          scopeReason:
            'Configuración estática o de workflows modificada; lint verificado sobre todo el repositorio.',
        };
      }
      const cmd = buildScopedLintCommand(changedFiles, maxLen);
      if (!cmd) {
        if (selScopes.frontend) {
          return {
            ...step,
            scopeReason:
              'Archivos de configuración o scripts del frontend modificados; lint completo.',
          };
        }
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin archivos .ts/.tsx cambiados para lint.',
        };
      }
      if (cmd.length > maxLen) {
        return {
          ...step,
          scopeReason: 'Demasiados archivos cambiados para línea de comandos; lint global.',
        };
      }
      return {
        ...step,
        scopedCommand: cmd,
        scopeReason: 'Lint con caché solo sobre archivos cambiados.',
      };
    }

    if (step.id === 'typecheck') {
      if (selScopes.prismaTypes) {
        return {
          ...step,
          scopeReason:
            'Migración o esquema de Prisma modificado; typecheck completo con db:generate.',
        };
      }
      const cmd = buildScopedTypecheckCommand(changedFiles);
      if (!cmd) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin archivos .ts/.tsx cambiados para typecheck.',
        };
      }
      return {
        ...step,
        scopedCommand: cmd,
        scopeReason: 'Typecheck incremental solo sobre paquetes afectados.',
      };
    }

    if (step.id === 'integration-tests') {
      const files = stripPackagePrefix(sel.backendIntegration ?? [], 'apps/backend/');
      if (files.length === 0) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin pruebas de integración afectadas.',
        };
      }
      const built = buildVitestScopedCommand(
        'backend',
        ['--project', 'integration'],
        files,
        maxLen,
        'apps/backend',
      );
      if (built.fileList) {
        return {
          ...step,
          scopedCommand: built.command,
          fileList: built.fileList,
          scopeReason: `${files.length} prueba(s) de integración seleccionada(s) (por archivo de lista).`,
        };
      }
      return {
        ...step,
        scopedCommand: built.command,
        scopeReason: `${files.length} prueba(s) de integración seleccionada(s).`,
      };
    }

    if (step.id === 'test-coverage') {
      const backendFiles = stripPackagePrefix(sel.backendUnit ?? [], 'apps/backend/');
      const frontendFiles = stripPackagePrefix(sel.frontend ?? [], 'apps/frontend/');
      const sharedFiles = stripPackagePrefix(sel.shared ?? [], 'packages/shared/');
      const coverageTargets = getBackendCoverageTargets(changedFiles);

      if (
        coverageTargets.length === 0 &&
        backendFiles.length === 0 &&
        frontendFiles.length === 0 &&
        sharedFiles.length === 0
      ) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin pruebas unitarias ni archivos de dominio/aplicación afectados.',
        };
      }

      const subCommands = [];
      const packagesFileList = {};
      let usesFileList = false;

      const covCmd = buildScopedBackendCoverageCommand(coverageTargets, backendFiles, maxLen);
      if (covCmd) {
        subCommands.push(covCmd.command);
        if (covCmd.fileList) {
          usesFileList = true;
          packagesFileList['apps/backend'] = {
            files: covCmd.fileList.files,
            coverageInclude: covCmd.fileList.coverageInclude,
          };
        }
      } else if (backendFiles.length > 0) {
        const built = buildVitestScopedCommand(
          'backend',
          ['--project', 'unit'],
          backendFiles,
          maxLen,
          'apps/backend',
        );
        subCommands.push(built.command);
        if (built.fileList) {
          usesFileList = true;
          packagesFileList['apps/backend'] = { files: built.fileList.files };
        }
      }

      if (frontendFiles.length > 0) {
        const built = buildVitestScopedCommand(
          'frontend',
          [],
          frontendFiles,
          maxLen,
          'apps/frontend',
        );
        subCommands.push(built.command);
        if (built.fileList) {
          usesFileList = true;
          packagesFileList['apps/frontend'] = { files: built.fileList.files };
        }
      }
      if (sharedFiles.length > 0) {
        const built = buildVitestScopedCommand(
          '@sigoa/shared',
          [],
          sharedFiles,
          maxLen,
          'packages/shared',
        );
        subCommands.push(built.command);
        if (built.fileList) {
          usesFileList = true;
          packagesFileList['packages/shared'] = { files: built.fileList.files };
        }
      }

      const listSuffix = usesFileList ? ' (por archivo de lista)' : '';
      return {
        ...step,
        scopedCommand: subCommands.join(' && '),
        ...(usesFileList ? { fileList: { packages: packagesFileList } } : {}),
        scopeReason:
          coverageTargets.length > 0
            ? `Cobertura sobre ${coverageTargets.length} archivo(s) cambiado(s) de dominio/aplicación${listSuffix}.`
            : `Sin cambios en domain/application; unitarias afectadas sin umbral de cobertura${listSuffix}.`,
      };
    }

    if (step.id === 'unit-tests') {
      const backendFiles = stripPackagePrefix(sel.backendUnit ?? [], 'apps/backend/');
      const frontendFiles = stripPackagePrefix(sel.frontend ?? [], 'apps/frontend/');
      const sharedFiles = stripPackagePrefix(sel.shared ?? [], 'packages/shared/');
      if (backendFiles.length === 0 && frontendFiles.length === 0 && sharedFiles.length === 0) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin pruebas unitarias afectadas.',
        };
      }
      const subCommands = [];
      const packagesFileList = {};
      let usesFileList = false;
      if (backendFiles.length > 0) {
        const built = buildVitestScopedCommand(
          'backend',
          ['--project', 'unit'],
          backendFiles,
          maxLen,
          'apps/backend',
        );
        subCommands.push(built.command);
        if (built.fileList) {
          usesFileList = true;
          packagesFileList['apps/backend'] = { files: built.fileList.files };
        }
      }
      if (frontendFiles.length > 0) {
        const built = buildVitestScopedCommand(
          'frontend',
          [],
          frontendFiles,
          maxLen,
          'apps/frontend',
        );
        subCommands.push(built.command);
        if (built.fileList) {
          usesFileList = true;
          packagesFileList['apps/frontend'] = { files: built.fileList.files };
        }
      }
      if (sharedFiles.length > 0) {
        const built = buildVitestScopedCommand(
          '@sigoa/shared',
          [],
          sharedFiles,
          maxLen,
          'packages/shared',
        );
        subCommands.push(built.command);
        if (built.fileList) {
          usesFileList = true;
          packagesFileList['packages/shared'] = { files: built.fileList.files };
        }
      }
      const totalUnit = backendFiles.length + frontendFiles.length + sharedFiles.length;
      return {
        ...step,
        scopedCommand: subCommands.join(' && '),
        ...(usesFileList ? { fileList: { packages: packagesFileList } } : {}),
        scopeReason: `${totalUnit} prueba(s) unitaria(s) afectada(s) sin cobertura global.`,
      };
    }

    if (step.id === 'pdf-stability') {
      const touchesPdf =
        (sel.backendIntegration ?? []).some((f) => f.includes('/src/shared/pdf/')) ||
        changedFiles.some((f) => touchesImageOrPdfScope(f.trim().replace(/\\/g, '/')));
      if (!touchesPdf) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin cambios ni pruebas afectadas de PDF.',
        };
      }
      return step;
    }

    if (step.id === 'e2e') {
      if (sel.e2e?.scope === 'none') {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: sel.e2e.reason || 'Sin cambios que afecten E2E.',
        };
      }
      if (options.mode === 'local') {
        const explicitFiles =
          sel.e2e?.scope === 'files' && Array.isArray(sel.e2e?.files) && sel.e2e.files.length > 0
            ? sel.e2e.files
            : null;
        const normalizedChanged = changedFiles.map((f) => f.trim().replace(/\\/g, '/'));
        const changedSpecs = normalizedChanged.filter((f) =>
          /^apps\/frontend\/e2e\/.*\.spec\.ts$/.test(f),
        );
        const onlyChangedSpecs =
          changedSpecs.length > 0 &&
          normalizedChanged.every(
            (f) =>
              /^apps\/frontend\/e2e\/.*\.spec\.ts$/.test(f) ||
              f.startsWith('docs/') ||
              f.endsWith('.md'),
          );
        const targetSpecs = explicitFiles ?? (onlyChangedSpecs ? changedSpecs : null);
        if (targetSpecs && targetSpecs.length > 0) {
          const relSpecs = targetSpecs.map((f) =>
            f.startsWith('apps/frontend/') ? f.slice('apps/frontend/'.length) : f,
          );
          const cmd = `pnpm --filter frontend test:e2e ${relSpecs.join(' ')}`;
          return {
            ...step,
            scopedCommand: cmd,
            scopeReason: explicitFiles
              ? `E2E: ${sel.e2e.reason || `${relSpecs.length} specs seleccionados`}`
              : `${relSpecs.length} prueba(s) E2E relacionada(s) seleccionada(s).`,
          };
        }
        return {
          ...step,
          scopeReason: `E2E completo: ${sel.e2e?.reason || 'ejecución completa'}`,
        };
      }
      return step;
    }

    if (step.id === 'build') {
      if (!touchesAppOrPackageCode(changedFiles, selectionResult)) {
        return {
          ...step,
          skippedByScope: true,
          scopeReason: 'Sin cambios de código en apps/ ni packages/.',
        };
      }
      return step;
    }

    if (imageSkipSet.has(step.id)) {
      return {
        ...step,
        skippedByScope: true,
        scopeReason: SCOPE_SKIP_REASON,
      };
    }

    return step;
  });
}

/** Máximo de archivos de prueba que se repiten con --repeat-scope changed (HU-078, D3). */
export const MAX_REPEATED_TEST_FILES = 10;

const REPEATABLE_STEP_IDS = new Set(['integration-tests', 'pdf-stability', 'e2e']);
const TEST_FILE_REGEX = /\.(test|spec)\.(ts|tsx|mjs|js)$/;

/**
 * Lee --repeat de los argumentos: entero positivo (1 por defecto).
 * @param {string[]} args
 * @returns {number}
 */
export function parseRepeat(args) {
  const index = args.indexOf('--repeat');
  if (index === -1) return 1;
  const raw = args[index + 1];
  if (raw === undefined || !/^[0-9]+$/.test(raw) || Number(raw) < 1) {
    throw new Error(`--repeat debe ser un entero positivo (recibido: '${raw ?? ''}').`);
  }
  return Number(raw);
}

/**
 * Lee --repeat-scope: 'changed' (por defecto cuando hay repeticiones) o 'all' (HU-078, D1).
 * @param {string[]} args
 * @param {number} repeat
 * @returns {'changed' | 'all'}
 */
export function parseRepeatScope(args, repeat) {
  const index = args.indexOf('--repeat-scope');
  if (index === -1) return repeat > 1 ? 'changed' : 'all';
  const raw = args[index + 1];
  if (raw !== 'changed' && raw !== 'all') {
    throw new Error(`--repeat-scope debe ser 'changed' o 'all' (recibido: '${raw ?? ''}').`);
  }
  return raw;
}

/**
 * Lee --repeat-max de los argumentos: entero positivo (MAX_REPEATED_TEST_FILES por defecto).
 * @param {string[]} args
 * @returns {number}
 */
export function parseRepeatMax(args) {
  const index = args.indexOf('--repeat-max');
  if (index === -1) return MAX_REPEATED_TEST_FILES;
  const raw = args[index + 1];
  if (raw === undefined || !/^[0-9]+$/.test(raw) || Number(raw) < 1) {
    throw new Error(`--repeat-max debe ser un entero positivo (recibido: '${raw ?? ''}').`);
  }
  return Number(raw);
}

/**
 * Selecciona pruebas nuevas/modificadas más las directamente afectadas (`explain` con `direct: true`),
 * ordenadas alfabéticamente y acotadas por `max`.
 * @param {Record<string, any> | null | undefined} selectionResult
 * @param {string[] | null | undefined} changedFiles
 * @param {number} [max=MAX_REPEATED_TEST_FILES]
 * @returns {{ files: string[], total: number, truncated: boolean }}
 */
export function selectRepeatableTests(
  selectionResult,
  changedFiles,
  max = MAX_REPEATED_TEST_FILES,
) {
  const files = new Set();
  for (const raw of changedFiles || []) {
    const normalized = raw.trim().replace(/\\/g, '/');
    if (normalized && TEST_FILE_REGEX.test(normalized)) {
      files.add(normalized);
    }
  }
  for (const item of selectionResult?.explain ?? []) {
    if (item?.direct && item?.target && TEST_FILE_REGEX.test(item.target)) {
      files.add(item.target.replace(/\\/g, '/'));
    }
  }
  const sorted = [...files].sort();
  return { files: sorted.slice(0, max), total: sorted.length, truncated: sorted.length > max };
}

/**
 * Selecciona las pruebas nuevas o modificadas a partir de `git diff --name-status`.
 * Descarta los borrados; de un renombrado toma la ruta nueva. Si hay más de `max`, conserva las
 * primeras por orden alfabético y lo indica en `truncated`.
 * @param {string} nameStatusOutput
 * @param {number} [max=MAX_REPEATED_TEST_FILES]
 * @returns {{ files: string[], total: number, truncated: boolean }}
 */
export function selectChangedTests(nameStatusOutput, max = MAX_REPEATED_TEST_FILES) {
  const files = new Set();
  for (const line of (nameStatusOutput || '').split(/\r?\n/)) {
    const parts = line.split('\t');
    const status = parts[0]?.trim();
    if (!status) continue;
    const kind = status[0];
    if (kind === 'D') continue;
    const file = kind === 'R' || kind === 'C' ? parts[2] : parts[1];
    if (!file) continue;
    const normalized = file.trim().replace(/\\/g, '/');
    if (TEST_FILE_REGEX.test(normalized)) files.add(normalized);
  }
  const sorted = [...files].sort();
  return { files: sorted.slice(0, max), total: sorted.length, truncated: sorted.length > max };
}

/**
 * Archivos que debe repetir cada paso repetible, con rutas relativas a su paquete.
 * @param {string} stepId
 * @param {string[]} changedTests
 * @returns {string[]}
 */
export function repeatTargetsFor(stepId, changedTests) {
  const backend = 'apps/backend/';
  const frontend = 'apps/frontend/';
  if (stepId === 'integration-tests') {
    return changedTests
      .filter((file) => file.startsWith(backend) && file.endsWith('.integration.test.ts'))
      .map((file) => file.slice(backend.length));
  }
  if (stepId === 'pdf-stability') {
    return changedTests
      .filter(
        (file) =>
          file.startsWith(backend) &&
          file.endsWith('.integration.test.ts') &&
          file.includes('/src/shared/pdf/'),
      )
      .map((file) => file.slice(backend.length));
  }
  if (stepId === 'e2e') {
    return changedTests
      .filter((file) => file.startsWith(`${frontend}e2e/`) && file.endsWith('.spec.ts'))
      .map((file) => file.slice(frontend.length));
  }
  return [];
}

function quoteArgument(value) {
  return `"${value}"`;
}

/**
 * Expande los pasos repetibles (integración, pdf, e2e) según el factor de repetición repeatCount.
 *
 * - scope 'all' (por defecto): el paso completo se repite N veces.
 * - scope 'changed': el paso completo corre una vez y, si hay pruebas nuevas o modificadas que le
 *   correspondan, esas pruebas corren N-1 veces más (Vitest) o con --repeat-each N-1 (Playwright).
 *   Sin pruebas que repetir, el paso corre completo una sola vez.
 * @param {Array<{ id: string, name: string, command?: string }>} steps
 * @param {number} [repeatCount=1]
 * @param {{ scope?: 'changed' | 'all', changedTests?: string[] }} [options]
 * @returns {Array<{ id: string, name: string, command?: string, iteration?: number }>}
 */
export function planRepeatedSteps(steps, repeatCount = 1, options = {}) {
  const scope = options.scope ?? 'all';
  const result = [];

  for (const step of steps) {
    if (step.skippedByScope || !REPEATABLE_STEP_IDS.has(step.id) || repeatCount <= 1) {
      result.push(step);
      continue;
    }

    if (scope === 'all') {
      for (let i = 1; i <= repeatCount; i++) {
        result.push({
          ...step,
          name: `${step.name} (Pasada ${i} de ${repeatCount})`,
          iteration: i,
        });
      }
      continue;
    }

    const targets = repeatTargetsFor(step.id, options.changedTests ?? []);
    if (targets.length === 0) {
      result.push(step);
      continue;
    }

    result.push({
      ...step,
      name: `${step.name} (Pasada 1 de ${repeatCount})`,
      iteration: 1,
    });
    const quoted = targets.map(quoteArgument).join(' ');
    if (step.id === 'e2e') {
      const command = `pnpm --filter frontend exec playwright test --repeat-each ${repeatCount - 1} ${quoted}`;
      result.push({
        ...step,
        name: `${step.name} (Pasadas 2 a ${repeatCount}, solo pruebas nuevas o modificadas)`,
        iteration: 2,
        command,
        parallelCommand: command,
        repeatedFiles: targets,
      });
    } else {
      const command = `pnpm --filter backend exec vitest run --project integration ${quoted}`;
      for (let i = 2; i <= repeatCount; i++) {
        result.push({
          ...step,
          name: `${step.name} (Pasada ${i} de ${repeatCount}, solo pruebas nuevas o modificadas)`,
          iteration: i,
          command,
          parallelCommand: command,
          scopedCommand: undefined,
          fileList: undefined,
          repeatedFiles: targets,
        });
      }
    }
  }

  return result;
}

/**
 * Parsea la salida de `git merge-tree --write-tree HEAD <base>`.
 * @param {string} output
 * @param {number} exitCode
 * @returns {{ hasConflict: boolean, conflictDetails?: string }}
 */
export function parseMergeTreeOutput(output, exitCode) {
  if (exitCode !== 0 || /conflict/i.test(output)) {
    return {
      hasConflict: true,
      conflictDetails: output.trim(),
    };
  }

  return { hasConflict: false };
}

/**
 * Valida la sincronía de la rama de trabajo con la rama base.
 * @param {{ behindCount: number, hasConflict: boolean, isOffline?: boolean }} data
 * @returns {{ valid: boolean, error?: string, warning?: string, actionSuggestion?: string, skippedUpdate?: boolean, reason?: string }}
 */
export function checkBranchSync(data) {
  if (data.isOffline) {
    return {
      valid: true,
      skippedUpdate: true,
      reason: 'Sin conexión a la red; se usó la referencia local de la rama base.',
    };
  }

  if (data.hasConflict) {
    return {
      valid: false,
      error:
        'Se detectaron conflictos de fusión con la rama base. Se requiere rebase o resolución de conflictos antes del PR.',
      actionSuggestion:
        'Ejecuta git fetch origin develop && git rebase origin/develop y resuelve los conflictos.',
    };
  }

  if (data.behindCount > 0) {
    return {
      valid: true,
      warning: `La rama está ${data.behindCount} commits detrás de la base.`,
      actionSuggestion: 'Ejecuta git rebase origin/develop para poner la rama al día con la base.',
    };
  }

  return { valid: true };
}

/**
 * Comprueba el resultado de consistencia de pnpm-lock.yaml.
 * @param {number} exitCode
 * @param {string} output
 * @returns {{ valid: boolean, error?: string }}
 */
export function checkLockfileConsistency(exitCode, output) {
  if (exitCode !== 0) {
    return {
      valid: false,
      error: `El lockfile pnpm-lock.yaml no está en sincronía con package.json. Ejecuta pnpm install localmente.\n${output}`,
    };
  }

  return { valid: true };
}

/**
 * Devuelve el nombre del archivo de informe para el modo dado.
 * El modo 'gate' usa su propio archivo para no sobrescribir la evidencia de 'local'.
 * @param {string} mode
 * @returns {'gate-report.json' | 'last-report.json'}
 */
export function reportFileFor(mode) {
  return mode === 'gate' ? 'gate-report.json' : 'last-report.json';
}

/**
 * Valida que un informe de verificación cumpla las reglas de frescura y confiabilidad (Reglas a - g).
 * @param {Object} report
 * @param {{ currentHeadSha: string, currentBranch: string, isTreeClean: boolean, now?: Date, changedFiles?: string[] | null }} currentContext
 * @param {{ requireMode?: 'quick'|'standard'|'full'|'local'|'gate', maxAgeHours?: number, maxAuditAgeHours?: number, requireScope?: boolean, rules?: Object }} [options={}]
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export const VALID_REQUIRE_MODES = ['quick', 'standard', 'full', 'local', 'gate'];

export function verifyReportStatus(report, currentContext, options = {}) {
  const errors = [];
  const warnings = [];
  const requireMode = options.requireMode || 'quick';
  const maxAgeHours = options.maxAgeHours || 24;
  const maxAuditAgeHours = options.maxAuditAgeHours || 2;
  const now = currentContext.now || new Date();

  if (!VALID_REQUIRE_MODES.includes(requireMode)) {
    return {
      valid: false,
      errors: [
        `Nivel '${requireMode}' desconocido para --require. Valores válidos: ${VALID_REQUIRE_MODES.join(', ')}.`,
      ],
      warnings,
    };
  }

  if (!report || typeof report !== 'object') {
    return {
      valid: false,
      errors: ['No existe o no se pudo leer el informe de verificación.'],
      warnings,
    };
  }

  // Regla (a): headSha y branch coinciden con el HEAD actual
  if (
    report.headSha !== currentContext.currentHeadSha ||
    report.branch !== currentContext.currentBranch
  ) {
    errors.push(
      `El informe corresponde a otro commit (${report.headSha} en ${report.branch}), pero el HEAD actual es ${currentContext.currentHeadSha} en ${currentContext.currentBranch}.`,
    );
  }

  // Regla (b): árbol limpio en la ejecución y ahora
  if (!report.cleanWorkingTree) {
    errors.push('El informe fue generado con cambios sin confirmar en el árbol de trabajo.');
  }
  if (!currentContext.isTreeClean) {
    errors.push(
      'El árbol actual está sucio (tiene cambios sin confirmar). Confirma o descarta los cambios.',
    );
  }

  // Regla (c): modo del informe cubre el nivel exigido (quick < standard < full; local y gate exactos)
  const modeLevels = { quick: 1, standard: 2, full: 3 };
  if (requireMode === 'local' || requireMode === 'gate') {
    if (report.mode !== requireMode) {
      errors.push(
        `El informe cubre el modo '${report.mode}', pero se requiere el nivel exacto '${requireMode}'.`,
      );
    }
    if (requireMode === 'local' && report.combined === true) {
      const combinedCheck = validateCombinedLocalEvidence(
        report,
        currentContext,
        options.fixCommits ?? [],
      );
      if (!combinedCheck.valid) {
        errors.push(...combinedCheck.errors);
      }
    }
  } else {
    const reportLevel = modeLevels[report.mode] || 0;
    const requiredLevel = modeLevels[requireMode] || 1;

    if (reportLevel < requiredLevel) {
      errors.push(
        `El informe cubre el modo '${report.mode}', pero se requiere el nivel requerido '${requireMode}'.`,
      );
    }
  }

  // Regla (d): ningún check con fallos ni omitidos en el alcance requerido
  if (report.overallStatus === 'failed') {
    errors.push('El informe contiene verificaciones con estado de fallos.');
  }
  if (report.overallStatus === 'omitted' && requireMode !== 'quick' && requireMode !== 'gate') {
    errors.push(
      'El informe contiene verificaciones con estado de omitidos dentro del alcance requerido.',
    );
  }

  // Regla (e): auditoría ejecutada hace <= maxAuditAgeHours
  const auditCheck = (report.checks || []).find((c) => c.id === 'audit');
  if (auditCheck && auditCheck.finishedAt) {
    const auditTime = new Date(auditCheck.finishedAt).getTime();
    const diffHours = (now.getTime() - auditTime) / (1000 * 60 * 60);
    if (diffHours > maxAuditAgeHours) {
      errors.push(
        `La auditoría de dependencias tiene más de ${maxAuditAgeHours} horas de antigüedad (${diffHours.toFixed(1)}h). Se requiere volver a auditar.`,
      );
    }
  }

  // Regla (f): informe completado hace <= maxAgeHours
  if (report.completedAt) {
    const reportTime = new Date(report.completedAt).getTime();
    const diffHours = (now.getTime() - reportTime) / (1000 * 60 * 60);
    if (diffHours > maxAgeHours) {
      errors.push(
        `El informe de verificación tiene más de ${maxAgeHours} horas de antigüedad (${diffHours.toFixed(1)}h).`,
      );
    }
  }

  // Regla (g): coherencia del alcance (scope) con los disparadores globales del diff
  if (!report.scope) {
    if (options.requireScope || requireMode === 'local') {
      errors.push(
        `El informe no registra el alcance de ejecución (scope); con --require ${requireMode} es obligatorio. Ejecuta ${requireMode === 'local' ? 'pnpm verify:local' : 'pnpm verify:pr:clean'}.`,
      );
    } else {
      warnings.push(
        'El informe anterior no registra el alcance (scope); considera regenerarlo con pnpm verify:pr:clean.',
      );
    }
  } else if (report.scope.mode === 'affected') {
    if (currentContext.changedFiles === null) {
      errors.push(
        'Alcance incoherente: no se pudo calcular el diff actual, por lo que se exige ejecutar todo.',
      );
    } else if (Array.isArray(currentContext.changedFiles)) {
      const rules = options.rules ?? loadRules();
      const lockfile = rules.packageRules?.lockfile ?? 'pnpm-lock.yaml';
      const hasManifest = currentContext.changedFiles.some(
        (file) => file === 'package.json' || file.endsWith('/package.json'),
      );
      const globalHit = currentContext.changedFiles.find(
        (file) => isGlobalTrigger(file, rules) && !(file === lockfile && hasManifest),
      );
      if (globalHit) {
        errors.push(
          `Alcance incoherente: el diff exige ejecutar todo por el disparador global '${globalHit}'.`,
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Lista de comandos o patrones de workflow excluidos justificadamente del runner local.
 */
export const WORKFLOW_EXCLUSIONS = [
  {
    pattern: /pnpm install --frozen-lockfile/,
    reason: 'Instalación de dependencias del runner en el CI.',
  },
  {
    pattern: /playwright install --with-deps chromium/,
    reason: 'Instalación de binarios del navegador Chromium en el runner de CI.',
  },
  {
    pattern: /set -euo pipefail/,
    reason: 'Validación bash de rama y título (cubierta por branch-name y validatePrTitle).',
  },
  {
    pattern: /DIAGNÓSTICO DEL ENTORNO/,
    reason: 'Diagnóstico condicional de Docker ante fallos.',
  },
  {
    pattern: /NEEDS_RESULTS/,
    reason: 'Paso agregador del estado de jobs requeridos en el CI.',
  },
  {
    pattern: /scripts\/ci\/affected\/audit\.mjs/,
    reason: 'Auditor de selección en el resumen del PR de GitHub Actions; solo aplica en CI.',
  },
  {
    pattern: /mkdir -p tmp\//,
    reason: 'Preparación de directorios temporales de informes y shards en el CI.',
  },
  {
    pattern: /check-shard-completeness\.mjs/,
    reason: 'Verificación de completitud entre shards del CI.',
  },
  {
    pattern: /ci-summary\.mjs/,
    reason: 'Publicación del resumen de pruebas lentas y tiempos por job en GitHub Actions.',
  },
  {
    pattern: /check-perf-budget\.mjs/,
    reason:
      'Presupuesto por prueba sobre informes JSON del CI (el verificador local reporta presupuestos sin fallar).',
  },
  {
    pattern: /ALTER SYSTEM SET fsync=off/,
    reason:
      'Ajuste de durabilidad en el servicio PostgreSQL efímero del CI (el equivalente local es postgres-test).',
  },
  {
    pattern: /scripts\/ci\/image-scope\.mjs/,
    reason:
      'Cálculo de alcance del job de imágenes en GitHub Actions (compartido con verify-pr-local).',
  },
  {
    pattern: /scripts\/ci\/job-pass-cache\.mjs/,
    reason: 'Caché de aprobado por job exclusiva del runner de GitHub Actions (HU-090, T-090-11).',
  },
  {
    pattern: /scripts\/ci\/repeat-changed-tests\.mjs/,
    reason: 'Repetición 3x de pruebas nuevas o modificadas en el CI (HU-088).',
  },
];

/**
 * Verifica la guardia anti-deriva entre pr-checks.yml y el plan del verificador local.
 * Asegura que ningún step de CI quede sin cobertura local o exclusión justificada.
 * @param {string} workflowYamlContent
 * @param {Array<{ id: string, name: string, command?: string }>} [mappedChecks]
 * @returns {{ inParity: boolean, unmappedCommands: string[] }}
 */
export function checkWorkflowDrift(workflowYamlContent, mappedChecks = buildExecutionPlan('full')) {
  const unmappedCommands = [];
  if (!workflowYamlContent) {
    return { inParity: true, unmappedCommands };
  }

  // Extraer todos los comandos de los bloques run:
  const runRegex = /^\s*run:\s*(?:\|)?\s*([^\n\r]+)/gm;
  let match;
  const mappedCommands = mappedChecks.map((c) => c.command).filter(Boolean);

  while ((match = runRegex.exec(workflowYamlContent)) !== null) {
    const rawCommand = match[1].trim();
    if (!rawCommand) continue;

    // Verificar si está excluido justificadamente
    const isExcluded = WORKFLOW_EXCLUSIONS.some((exc) => exc.pattern.test(rawCommand));
    if (isExcluded) continue;

    // Verificar si está cubierto por algún comando del plan
    const isMapped = mappedCommands.some((mc) => {
      // Coincidencia exacta o coincidencia por comando base
      if (mc === rawCommand) return true;
      if (rawCommand.includes('for i in 1 2 3') && mc.includes('src/shared/pdf')) return true;
      if (rawCommand.includes('vitest run') && mc.includes('vitest run')) return true;
      if (rawCommand.includes('pnpm check:env-parity') && mc.includes('check:env-parity'))
        return true;
      if (rawCommand.includes('check:test-patterns') && mc.includes('check:test-patterns'))
        return true;
      if (rawCommand.includes('check:e2e-map') && mc.includes('check:e2e-map')) return true;
      if (
        (rawCommand.includes('check-windows-paths') ||
          rawCommand.includes('check:windows-paths')) &&
        mc.includes('check-windows-paths')
      )
        return true;
      if (rawCommand.includes('pnpm lint') && mc.includes('pnpm lint')) return true;
      if (rawCommand.includes('pnpm format:check') && mc.includes('pnpm format:check')) return true;
      if (rawCommand.includes('pnpm typecheck') && mc.includes('pnpm typecheck')) return true;
      if (rawCommand.includes('pnpm depcruise') && mc.includes('pnpm depcruise')) return true;
      if (rawCommand.includes('prisma migrate deploy') && mc.includes('prisma migrate deploy'))
        return true;
      if (rawCommand.includes('test:integration') && mc.includes('test:integration')) return true;
      if (rawCommand.includes('test:coverage') && mc.includes('test:coverage')) return true;
      if (rawCommand.includes('pnpm build') && mc.includes('pnpm build')) return true;
      if (rawCommand.includes('pnpm audit') && mc.includes('pnpm audit')) return true;
      if (
        rawCommand.includes('verify-compose-hardening') &&
        mc.includes('verify-compose-hardening')
      )
        return true;
      if (rawCommand.includes('smoke-image.sh') && mc.includes('smoke-image.sh')) return true;
      if (rawCommand.includes('smoke-fresh-deploy.sh') && mc.includes('smoke-fresh-deploy.sh'))
        return true;
      if (rawCommand.includes('test:e2e') && mc.includes('test:e2e')) return true;
      if (
        (rawCommand.includes('check-public-safety.test.mjs') ||
          rawCommand.includes('check-public-safety.mjs')) &&
        mc.includes('check-public-safety')
      )
        return true;
      return false;
    });

    if (!isMapped) {
      unmappedCommands.push(rawCommand);
    }
  }

  return {
    inParity: unmappedCommands.length === 0,
    unmappedCommands,
  };
}

/**
 * Orden en que se inician los grupos paralelos (HU-078): primero los más pesados.
 */
export const PARALLEL_GROUP_ORDER = [
  'convenciones',
  'integracion',
  'e2e',
  'cobertura',
  'estaticas',
  'imagenes',
];

/**
 * Grupo paralelo de cada paso del plan. Un paso sin grupo es un error de programación:
 * así ninguna comprobación nueva queda fuera de la ejecución.
 */
const STEP_PARALLEL_GROUP = {
  'branch-name': 'convenciones',
  'commit-messages': 'convenciones',
  'forbidden-files': 'convenciones',
  'public-safety': 'convenciones',
  'branch-sync': 'convenciones',
  'env-parity': 'estaticas',
  'windows-paths': 'estaticas',
  'test-patterns': 'estaticas',
  'e2e-map': 'estaticas',
  audit: 'estaticas',
  format: 'estaticas',
  lint: 'estaticas',
  depcruise: 'estaticas',
  typecheck: 'estaticas',
  'lockfile-consistency': 'estaticas',
  'compose-config': 'imagenes',
  'compose-hardening': 'imagenes',
  'docker-smoke': 'imagenes',
  'fresh-deploy': 'imagenes',
  'disposable-db': 'integracion',
  'integration-tests': 'integracion',
  'pdf-stability': 'integracion',
  'test-coverage': 'cobertura',
  'unit-tests': 'cobertura',
  build: 'cobertura',
  e2e: 'e2e',
};

/** Grupos cuyos pasos usan base de datos: cada uno con su base desechable (HU-078, D7). */
export const DATABASE_PARALLEL_GROUPS = new Set(['integracion', 'e2e']);

/** Concurrencia por defecto de los grupos (HU-078, D8). */
export const DEFAULT_JOBS = 3;

/** Grupos sensibles al tiempo (navegador real): corren solos, sin competir por CPU (HU-078). */
export const EXCLUSIVE_PARALLEL_GROUPS = ['e2e'];

/**
 * Reparte los pasos del plan en grupos que se pueden ejecutar en paralelo.
 * Cada paso queda en exactamente un grupo; dentro del grupo conserva el orden del plan.
 * @param {Array<{ id: string }>} steps
 * @returns {Array<{ id: string, steps: Array<{ id: string, parallelGroup: string }> }>}
 */
export function planParallelGroups(steps) {
  const groups = new Map(PARALLEL_GROUP_ORDER.map((id) => [id, []]));
  for (const [order, step] of steps.entries()) {
    const groupId = STEP_PARALLEL_GROUP[step.id];
    if (!groupId) {
      throw new Error(`El paso '${step.id}' no tiene grupo paralelo asignado.`);
    }
    groups.get(groupId).push({ ...step, parallelGroup: groupId, order });
  }
  return PARALLEL_GROUP_ORDER.map((id) => ({ id, steps: groups.get(id) })).filter(
    (group) => group.steps.length > 0,
  );
}

/**
 * Lee --jobs de los argumentos. Debe ser un entero positivo.
 * @param {string[]} args
 * @returns {number}
 */
export function parseJobs(args) {
  const index = args.indexOf('--jobs');
  if (index === -1) return DEFAULT_JOBS;
  const raw = args[index + 1];
  if (raw === undefined || !/^[0-9]+$/.test(raw) || Number(raw) < 1) {
    throw new Error(`--jobs debe ser un entero positivo (recibido: '${raw ?? ''}').`);
  }
  return Number(raw);
}

/**
 * Cola con concurrencia limitada: ejecuta a lo sumo `jobs` grupos a la vez. Un grupo que falla o lanza
 * una excepción no detiene a los demás: todos terminan y cada resultado trae su valor o su error.
 * @template T
 * @param {Array<{ id: string }>} groups
 * @param {number} jobs
 * @param {(group: { id: string }) => Promise<T>} runGroup
 * @param {{ exclusiveIds?: string[] }} [options] grupos que se ejecutan solos, al final
 * @returns {Promise<Array<{ group: { id: string }, value?: T, error?: unknown }>>}
 */
export async function runGroupsWithLimit(groups, jobs, runGroup, options = {}) {
  const exclusiveIds = new Set(options.exclusiveIds ?? []);
  const results = new Array(groups.length);
  const pooled = groups.filter((group) => !exclusiveIds.has(group.id));
  const exclusive = groups.filter((group) => exclusiveIds.has(group.id));
  const runOne = async (group) => {
    const index = groups.indexOf(group);
    try {
      results[index] = { group, value: await runGroup(group) };
    } catch (error) {
      results[index] = { group, error };
    }
  };
  let next = 0;
  const worker = async () => {
    while (next < pooled.length) {
      const group = pooled[next];
      next += 1;
      await runOne(group);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, pooled.length) }, worker));
  // Los grupos exclusivos corren solos, cuando ya no queda ningún otro en ejecución.
  for (const group of exclusive) await runOne(group);
  return results;
}

/**
 * Servidor del que salen las bases desechables. Un solo valor por defecto, el mismo de la sonda y de
 * `docker-compose.yml` (`postgres-test`, puerto 5434): el 5433 es el servidor de desarrollo, con
 * `fsync` activo, y hacía la integración entre 4 y 5 veces más lenta (HU-094, T-094-03).
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @returns {string}
 */
export function resolveBaseDatabaseUrl(baseEnv = process.env) {
  return resolveTestDatabaseUrl(baseEnv);
}

/**
 * Entorno de un grupo. Los grupos con base de datos reciben su propia base desechable.
 * @param {string} groupId
 * @param {{ baseEnv?: NodeJS.ProcessEnv, dbName?: string }} [options]
 * @returns {NodeJS.ProcessEnv}
 */
export function buildGroupEnvironment(groupId, options = {}) {
  const baseEnv = options.baseEnv ?? process.env;
  const env = { ...baseEnv };
  if (DATABASE_PARALLEL_GROUPS.has(groupId) && options.dbName) {
    const url = new URL(resolveBaseDatabaseUrl(baseEnv));
    url.pathname = `/${options.dbName}`;
    env.DATABASE_URL = url.toString();
    env.TEST_DATABASE_URL = url.toString();
  }
  return env;
}

/**
 * Elige el comando de un paso: en la ejecución por grupos se usa `parallelCommand` (sin repetir
 * build:shared ni db:generate, que se hacen una vez antes de los grupos).
 * @param {{ command?: string, parallelCommand?: string }} step
 * @returns {string | undefined}
 */
export function commandForParallelRun(step) {
  return step.scopedCommand ?? step.parallelCommand ?? step.command;
}

const IS_WINDOWS = os.type() === 'Windows_NT';

/** Preparación única antes de los grupos paralelos (HU-078; T-078-13 la completa en el tramo 2). */
export const PREPARATION_COMMAND = 'pnpm build:shared && pnpm db:generate';

const MAX_INTEGRATION_WORKERS = 32;

/**
 * Workers de integración efectivos. Replica `resolveWorkerCount` de
 * `apps/backend/src/test/db/worker-databases.ts` (una prueba comprueba que coinciden), porque este
 * script es `.mjs` y no puede importar el módulo TypeScript.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {number} [cpuCount]
 * @returns {number}
 */
export function resolveIntegrationWorkers(env = process.env, cpuCount = os.availableParallelism()) {
  const raw = env.TEST_DB_WORKERS;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (!/^[0-9]+$/.test(raw.trim()) || parsed < 1 || parsed > MAX_INTEGRATION_WORKERS) {
      throw new Error(
        `TEST_DB_WORKERS debe ser un entero entre 1 y ${MAX_INTEGRATION_WORKERS} (recibido: '${raw}').`,
      );
    }
    return parsed;
  }
  if (env.CI) return 1;
  return Math.max(1, Math.min(4, Math.floor(cpuCount / 2)));
}

const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/**
 * Observa la salida de un proceso y acumula los resúmenes que imprime Vitest («Test Files … (N)» y
 * «Duration …»). Recibe trozos arbitrarios: conserva la línea incompleta hasta que llega el resto.
 * @returns {{ push: (chunk: string | Buffer) => void, summary: () => ({ files: number, vitestDurationMs: number } | null) }}
 */
export function createVitestOutputObserver() {
  let carry = '';
  let files = 0;
  let durationMs = 0;
  let found = false;
  const readLine = (rawLine) => {
    const line = rawLine.replace(ANSI_PATTERN, '');
    const filesMatch = line.match(/^\s*Test Files\s+.*\((\d+)\)\s*$/);
    if (filesMatch) {
      files += Number(filesMatch[1]);
      found = true;
      return;
    }
    const durationMatch = line.match(/^\s*Duration\s+(\d+(?:\.\d+)?)(ms|s)\b/);
    if (durationMatch) {
      const value = Number(durationMatch[1]);
      durationMs += Math.round(durationMatch[2] === 's' ? value * 1000 : value);
      found = true;
    }
  };
  return {
    push(chunk) {
      const lines = (carry + chunk).split(/\r?\n/);
      carry = lines.pop() ?? '';
      for (const line of lines) readLine(line);
    },
    summary() {
      if (carry) {
        readLine(carry);
        carry = '';
      }
      return found ? { files, vitestDurationMs: durationMs } : null;
    },
  };
}

/**
 * Campos de Vitest que se agregan a un paso del informe (HU-094). Devuelve `null` si el paso no
 * ejecutó Vitest.
 * @param {{ summary: ({ files: number, vitestDurationMs: number } | null), workers: number | null, processDurationMs: number, dbPrepMs: number | null }} input
 */
export function buildVitestReport({ summary, workers, processDurationMs, dbPrepMs }) {
  if (!summary) return null;
  return {
    files: summary.files,
    workers,
    vitestDurationMs: summary.vitestDurationMs,
    processDurationMs,
    dbPrepMs,
  };
}

/** Nombre de la plantilla de una base de pruebas (`x_test` → `x_tpl_test`). */
export function templateNameFor(dbName) {
  return `${dbName.replace(/_test$/, '')}_tpl_test`;
}

/**
 * Plan de la preparación de bases (HU-078, D6): una sola migración de la plantilla de la ejecución y,
 * después, el clonado de la base y de la plantilla de cada grupo con base de datos.
 * @param {{ runDbName: string, groupDbNames: string[] }} options
 * @returns {Array<{ type: 'migrate-template' | 'clone-base' | 'clone-template', create?: string, from?: string, base?: string }>}
 */
export function planTemplatePreparation({ runDbName, groupDbNames }) {
  const runTemplate = templateNameFor(runDbName);
  const steps = [{ type: 'migrate-template', base: runDbName, create: runTemplate }];
  for (const groupDb of groupDbNames) {
    steps.push({ type: 'clone-base', create: groupDb, from: runTemplate });
    steps.push({ type: 'clone-template', create: templateNameFor(groupDb), from: runTemplate });
  }
  return steps;
}

/** Cliente de administración de PostgreSQL (base `postgres`) usando el pg del backend. */
async function openAdminClient(baseEnv) {
  const require = createRequire(path.resolve('apps', 'backend', 'package.json'));
  const pg = require('pg');
  const adminUrl = new URL(resolveBaseDatabaseUrl(baseEnv));
  adminUrl.pathname = '/postgres';
  const client = new pg.Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 5000,
  });
  await client.connect();
  return client;
}

/**
 * Crea las bases de los grupos clonando la plantilla migrada. Solo con nombres desechables.
 * La plantilla clonada conserva el comentario con el hash de migraciones para que la integración
 * paralela no vuelva a migrar.
 */
async function cloneFromTemplate(steps, baseEnv) {
  const client = await openAdminClient(baseEnv);
  try {
    for (const step of steps) {
      if (step.type === 'migrate-template') continue;
      if (!isSafeToDropDatabase(step.create) || !isSafeToDropDatabase(step.from)) {
        throw new Error(`Nombre de base no permitido: ${step.create} desde ${step.from}`);
      }
      await client.query(`CREATE DATABASE "${step.create}" TEMPLATE "${step.from}"`);
      if (step.type === 'clone-template') {
        const comment = await client.query(
          "SELECT shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname = $1",
          [step.from],
        );
        const value = comment.rows[0]?.comment;
        if (value) {
          await client.query(
            `COMMENT ON DATABASE "${step.create}" IS '${value.replace(/'/g, "''")}'`,
          );
        }
      }
    }
  } finally {
    await client.end();
  }
}

/**
 * Ejecuta un proceso sin bloquear el ciclo de eventos. Termina el árbol de procesos si vence el plazo.
 * @returns {Promise<{ ok: boolean, error?: string, vitest: ({ files: number, vitestDurationMs: number } | null) }>}
 */
function runProcess(file, args, { shell, env, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(file, args, {
      shell,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: !IS_WINDOWS,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const vitestObserver = createVitestOutputObserver();
    child.stdout.on('data', (chunk) => {
      stdout = (stdout + chunk).slice(-4000);
      vitestObserver.push(chunk.toString());
    });
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-4000);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (IS_WINDOWS) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, error: error.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const vitest = vitestObserver.summary();
      if (timedOut) {
        resolve({ ok: false, error: `Tiempo agotado (${timeoutMs} ms).`, timedOut: true, vitest });
      } else if (code === 0) {
        resolve({ ok: true, vitest });
      } else {
        resolve({
          ok: false,
          error: (stderr || stdout || `Código de salida ${code}`).slice(-500),
          vitest,
        });
      }
    });
  });
}

/**
 * Elimina las bases desechables de un grupo (principal, plantilla y workers). Solo toca nombres que
 * cumplen el patrón estricto de isSafeToDropDatabase. Un fallo es una advertencia, no un error.
 */
async function dropDisposableDatabases(dbNames, baseEnv) {
  try {
    const client = await openAdminClient(baseEnv);
    try {
      for (const dbName of dbNames) {
        const prefix = dbName.replace(/_test$/, '');
        const found = await client.query('SELECT datname FROM pg_database WHERE datname ~ $1', [
          `^${prefix}(_tpl|_w[0-9]+)?_test$`,
        ]);
        for (const row of found.rows) {
          if (isSafeToDropDatabase(row.datname)) {
            await client.query(`DROP DATABASE IF EXISTS "${row.datname}" WITH (FORCE)`);
          }
        }
      }
    } finally {
      await client.end();
    }
  } catch (error) {
    console.warn(`Advertencia: no se pudieron eliminar las bases desechables: ${error.message}`);
  }
}

/**
 * Función principal CLI
 */
async function runCli() {
  const args = process.argv.slice(2);
  const isStatus = args.includes('--status');
  const cacheDir = path.resolve('node_modules', '.cache', 'sigoa-verify');
  const affectedCacheDir = path.resolve('node_modules', '.cache', 'sigoa-affected');
  fs.mkdirSync(affectedCacheDir, { recursive: true });
  const reportPath = path.join(cacheDir, 'last-report.json');

  const { execSync } = await import('node:child_process');

  function getGit(cmd) {
    try {
      return execSync(cmd, { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  }

  const currentHeadSha = getGit('git rev-parse --short HEAD') || getGit('git rev-parse HEAD');
  const currentBranch = getGit('git branch --show-current');
  const currentStatus = getGit('git status --porcelain');
  const isTreeClean = currentStatus === '';

  const baseBranchForStatus = args.includes('--base')
    ? args[args.indexOf('--base') + 1]
    : 'develop';

  // Modo Status Gate
  if (isStatus) {
    let requireMode = 'quick';
    const reqIndex = args.indexOf('--require');
    if (reqIndex !== -1 && args[reqIndex + 1]) {
      requireMode = args[reqIndex + 1];
    }

    if (!VALID_REQUIRE_MODES.includes(requireMode)) {
      console.error(
        `❌ [verify:pr:status] Nivel '${requireMode}' desconocido para --require. Valores válidos: ${VALID_REQUIRE_MODES.join(', ')}.`,
      );
      process.exit(1);
    }

    const statusReportFile = reportFileFor(requireMode);
    const statusReportPath = path.join(cacheDir, statusReportFile);

    if (!fs.existsSync(statusReportPath)) {
      const commandHint =
        requireMode === 'local'
          ? 'pnpm verify:local'
          : requireMode === 'gate'
            ? 'pnpm verify:gate'
            : `pnpm verify:pr${requireMode === 'full' ? ':full' : requireMode === 'standard' ? '' : ':quick'}`;
      console.error(
        `❌ [verify:pr:status] No existe un informe previo en node_modules/.cache/sigoa-verify/${statusReportFile}.`,
      );
      console.error(`👉 Ejecuta '${commandHint}' primero.`);
      process.exit(1);
    }

    let reportData;
    try {
      reportData = JSON.parse(fs.readFileSync(statusReportPath, 'utf-8'));
    } catch {
      console.error(`❌ [verify:pr:status] Error al parsear ${statusReportFile}.`);
      process.exit(1);
    }

    const statusChangedFiles = collectChangedFiles({
      base: baseBranchForStatus,
      mergeBase: true,
    });
    const fixCommitsForStatus =
      reportData?.combined && reportData?.base?.headSha
        ? collectFixDiffBetweenCommits(reportData.base.headSha, process.cwd()).fixCommits
        : [];
    const verification = verifyReportStatus(
      reportData,
      {
        currentHeadSha,
        currentBranch,
        isTreeClean,
        changedFiles: statusChangedFiles,
        now: new Date(),
      },
      {
        requireMode,
        requireScope: requireMode === 'full' || requireMode === 'local',
        fixCommits: fixCommitsForStatus,
      },
    );

    for (const warn of verification.warnings) {
      console.warn(`⚠ [verify:pr:status] ${warn}`);
    }

    if (!verification.valid) {
      console.error(
        `❌ [verify:pr:status] El informe actual no satisface los requisitos para el nivel '${requireMode}':`,
      );
      for (const err of verification.errors) {
        console.error(`   • ${err}`);
      }
      process.exit(1);
    }

    console.log(
      `✔ [verify:pr:status] Informe vigente y confiable para ${currentBranch} (${currentHeadSha}) en nivel '${requireMode}'.`,
    );
    process.exit(0);
  }

  // Modo Ejecución de Verificaciones
  let mode = 'standard';
  const modeIndex = args.indexOf('--mode');
  if (modeIndex !== -1 && args[modeIndex + 1]) {
    mode = args[modeIndex + 1];
  }

  let repeat;
  let repeatScope;
  let repeatMax;
  try {
    repeat = mode === 'local' || mode === 'gate' ? 1 : parseRepeat(args);
    repeatScope = parseRepeatScope(args, repeat);
    repeatMax = parseRepeatMax(args);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }

  let only = undefined;
  const onlyIndex = args.indexOf('--only');
  if (onlyIndex !== -1 && args[onlyIndex + 1]) {
    only = args[onlyIndex + 1].split(',').map((s) => s.trim());
  }

  const baseBranch = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'develop';
  const title = args.includes('--title') ? args[args.indexOf('--title') + 1] : undefined;
  const isJson = args.includes('--json');

  let jobs;
  try {
    jobs = parseJobs(args);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }

  const startedAt = new Date().toISOString();
  console.log(
    `\nIniciando verificación local de PR (Modo: ${mode}, Rama: ${currentBranch}, Grupos en paralelo: ${jobs})...\n`,
  );

  const forceAll = args.includes('--force-all');
  const explainMode = args.includes('--explain');
  const isCi = Boolean(process.env.CI);
  let rerunArgs;
  try {
    rerunArgs = parseRerunArgs(args);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }

  let rerunContext = null;
  let changedFilesForScope = collectChangedFiles({
    base: baseBranch,
    mergeBase: true,
  });
  let selectionResult = runSelection({
    base: baseBranch,
    mergeBase: true,
    changedFiles: changedFilesForScope,
  });

  if (rerunArgs.rerunFailed && mode === 'local') {
    const baseReportPath = path.join(
      process.cwd(),
      'node_modules',
      '.cache',
      'sigoa-verify',
      'last-report.json',
    );
    let baseReport = null;
    if (fs.existsSync(baseReportPath)) {
      try {
        baseReport = JSON.parse(fs.readFileSync(baseReportPath, 'utf-8'));
      } catch {
        baseReport = null;
      }
    }
    const { fixDiffFiles, fixCommits } = baseReport?.headSha
      ? collectFixDiffBetweenCommits(baseReport.headSha, process.cwd())
      : { fixDiffFiles: [], fixCommits: [] };
    const fixSelection = runSelection({
      base: baseReport?.headSha || baseBranch,
      changedFiles: fixDiffFiles,
    });
    const threshold = evaluateRerunThreshold({
      baseReport,
      currentHeadSha: currentHeadSha,
      currentBranch,
      fixDiffFiles,
      fixCommits,
      declaredCauses: rerunArgs.causes,
      selectionResult: fixSelection,
    });

    if (threshold.decision === 'blocked') {
      console.error(`❌ ${threshold.reason}`);
      process.exit(1);
    }
    if (threshold.decision === 'none') {
      console.log(`✔ ${threshold.reason}`);
      process.exit(0);
    }
    if (threshold.decision === 'full') {
      if (rerunArgs.noFallback) {
        console.error(`❌ Repetición parcial rechazada por umbral (${threshold.reason})`);
        process.exit(1);
      }
      console.warn(`⚠ Umbral excedido (${threshold.reason}). Ejecutando verify:local completo...`);
    } else if (threshold.decision === 'partial') {
      const rerunPlan = buildRerunPlan({
        baseReport,
        thresholdResult: threshold,
        selectionResult: fixSelection,
        fixDiffFiles,
      });
      only = rerunPlan.onlyCheckIds;
      if (rerunPlan.sameSelection) {
        // Tiempo agotado: no hubo corrección; la selección es la del informe base, no la del diff vacío.
        selectionResult = runSelection({ base: baseReport.baseSha || baseBranch });
      } else {
        changedFilesForScope = rerunPlan.fixDiffFiles;
        selectionResult = fixSelection;
      }
      rerunContext = { baseReport, rerunPlan, declaredCauses: rerunArgs.causes, fixCommits };
      if (rerunArgs.explain) {
        console.log('Plan de repetición dirigida (--explain):');
        for (const line of rerunPlan.explain) console.log(`  ${line}`);
      }
    }
  }

  const rawPlan = buildExecutionPlan(mode, { only, baseBranch });
  const scopeSummary = buildScopeSummary(selectionResult, {
    ci: isCi,
    forceAll,
  });

  const changedTests =
    repeat > 1 && repeatScope === 'changed'
      ? selectRepeatableTests(selectionResult, changedFilesForScope, repeatMax)
      : { files: [], total: 0, truncated: false };
  if (changedTests.truncated) {
    console.warn(
      `Advertencia: hay ${changedTests.total} pruebas nuevas, modificadas o directamente afectadas; se repiten solo las primeras ${repeatMax} por orden alfabético.`,
    );
  }

  if (explainMode) {
    console.log(`Alcance: ${scopeSummary.mode} · Motivo: ${scopeSummary.reason}`);
    for (const item of selectionResult.explain ?? []) {
      console.log(`  - ${item.target}: ${item.reason}`);
    }
  }

  const scopedPlan = applyScopeToPlan(rawPlan, selectionResult, {
    ci: isCi,
    forceAll,
    mode,
    changedFiles: changedFilesForScope,
  });
  const plan = planRepeatedSteps(scopedPlan, repeat, {
    scope: repeatScope,
    changedTests: changedTests.files,
  });
  const groups = planParallelGroups(plan);
  const results = new Map();

  // Una base desechable por grupo con base de datos (D7).
  const dbNameByGroup = new Map(
    groups
      .filter(
        (group) =>
          DATABASE_PARALLEL_GROUPS.has(group.id) &&
          group.steps.some((step) => !step.skippedByScope),
      )
      .map((group) => [group.id, generateDisposableDbName()]),
  );

  // Tiempo de preparar las bases desechables (migrar la plantilla y clonarlas); lo llena la preparación.
  const preparationTimings = { dbPrepMs: null };

  async function runStep(check, env) {
    const checkStart = Date.now();
    const finish = (status, extra = {}) => {
      const result = {
        ...check,
        status,
        durationMs: Date.now() - checkStart,
        finishedAt: new Date().toISOString(),
        ...extra,
      };
      const icon = status === 'ok' ? '✔' : '✖';
      console.log(
        `${icon} [${check.parallelGroup ?? 'preparacion'}] ${check.name} (${(result.durationMs / 1000).toFixed(1)}s)`,
      );
      return result;
    };

    if (check.skippedByScope) {
      const skipReason = check.scopeReason || SCOPE_SKIP_REASON;
      const result = {
        ...check,
        status: 'omitted',
        durationMs: 0,
        reason: skipReason,
      };
      console.log(`⚠ [${check.parallelGroup}] ${check.name} (${skipReason})`);
      return result;
    }

    // Verificaciones internas puras
    if (check.id === 'branch-name') {
      const res = validateBranchName(currentBranch);
      return res.valid ? finish('ok') : finish('failed', { error: res.error });
    }

    if (check.id === 'commit-messages') {
      const commitLog = getGit(
        `git log --no-merges ${baseBranch}..HEAD --pretty=format:"%B---COMMIT---"`,
      );
      const rawCommits = commitLog
        .split('---COMMIT---')
        .map((c) => c.trim())
        .filter(Boolean);
      for (const commitMsg of rawCommits) {
        const val = validateCommitMessage(commitMsg);
        if (!val.valid) return finish('failed', { error: val.violations.join('; ') });
      }
      return finish('ok');
    }

    if (check.id === 'forbidden-files') {
      const changedFilesRaw = getGit(`git diff --name-only ${baseBranch}...HEAD`);
      const changedFiles = changedFilesRaw
        .split('\n')
        .map((f) => f.trim())
        .filter(Boolean);
      const res = validateForbiddenFiles(changedFiles);
      return res.valid ? finish('ok') : finish('failed', { error: res.violations.join('; ') });
    }

    if (check.id === 'branch-sync') {
      const behindRaw = getGit(`git rev-list --count HEAD..${baseBranch}`);
      const behindCount = parseInt(behindRaw, 10) || 0;
      const mergeTreeRes = getGit(`git merge-tree --write-tree HEAD ${baseBranch}`);
      const parseConflict = parseMergeTreeOutput(mergeTreeRes, 0);
      const syncRes = checkBranchSync({ behindCount, hasConflict: parseConflict.hasConflict });
      return syncRes.valid
        ? finish('ok', { reason: syncRes.warning })
        : finish('failed', { error: syncRes.error });
    }

    // Ejecución de script de shell (.sh) mediante bash resuelto
    if (check.script) {
      const outcome = await runProcess(resolveBashPath(), [check.script, ...(check.args || [])], {
        shell: false,
        env,
        timeoutMs: check.timeoutMs || 120_000,
      });
      return outcome.ok ? finish('ok') : finish('failed', { error: outcome.error });
    }

    // Comandos de shell externos
    const command = commandForParallelRun(check);
    if (command) {
      const listHandle = check.fileList
        ? writeFileList({
            ...check.fileList,
            root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'),
          })
        : null;
      const stepEnv = listHandle ? { ...env, ...listHandle.env } : env;
      try {
        const processStart = Date.now();
        const outcome = await runProcess(command, [], {
          shell: true,
          env: stepEnv,
          timeoutMs: check.timeoutMs || 120_000,
        });
        const vitest = buildVitestReport({
          summary: outcome.vitest,
          workers: check.id === 'integration-tests' ? resolveIntegrationWorkers(stepEnv) : null,
          processDurationMs: Date.now() - processStart,
          dbPrepMs: check.id === 'integration-tests' ? preparationTimings.dbPrepMs : null,
        });
        const extra = vitest ? { vitest } : {};
        if (vitest) console.log(`    ${formatVitestLine(vitest)}`);
        return outcome.ok
          ? finish('ok', extra)
          : finish('failed', {
              error: outcome.error,
              ...(outcome.timedOut ? { timedOut: true } : {}),
              ...extra,
            });
      } finally {
        listHandle?.cleanup();
      }
    }

    return finish('ok');
  }

  async function runGroup(group) {
    const env = buildGroupEnvironment(group.id, {
      dbName: dbNameByGroup.get(group.id),
    });
    for (const check of group.steps) {
      results.set(check, await runStep(check, env));
    }
  }

  const runDbNames = [];
  let executedChecks = [];
  let testDatabase;
  try {
    // Preparación única antes de los grupos: los pasos usan el resultado sin repetirla.
    const needsPreparation = groups.some(
      (g) =>
        g.id !== 'convenciones' &&
        g.id !== 'imagenes' &&
        g.steps.some((step) => !step.skippedByScope),
    );
    let preparation;
    if (needsPreparation) {
      const prepPlan = planWorkspacePreparation({
        root: process.cwd(),
        mode,
        isCi,
        isClean: args.includes('--clean'),
      });
      if (prepPlan.skipAll) {
        preparation = {
          id: 'workspace-preparation',
          name: 'Preparación (build:shared y db:generate)',
          group: 'calidad',
          status: 'ok',
          skippedByScope: true,
          scopeReason: prepPlan.reason,
          durationMs: 0,
          finishedAt: new Date().toISOString(),
        };
        console.log(`↷ [preparacion] ${preparation.name} — ${prepPlan.reason}`);
      } else {
        preparation = await runStep(
          {
            id: 'workspace-preparation',
            name: 'Preparación (build:shared y db:generate)',
            group: 'calidad',
            command: prepPlan.command || PREPARATION_COMMAND,
            ...(prepPlan.reason ? { scopeReason: prepPlan.reason } : {}),
            timeoutMs: 180_000,
            actionSuggestion: 'Corrige los errores de compilación de @sigoa/shared o de Prisma.',
          },
          process.env,
        );
        if (preparation.status === 'ok') {
          prepPlan.writeCache();
        }
      }
    }

    // Inspeccionar fsync y conectividad del servidor PostgreSQL de pruebas antes de migrar.
    if (dbNameByGroup.size > 0) {
      testDatabase = await probeTestPostgres(process.env);
      if (testDatabase.warning) {
        console.warn(`⚠ ${testDatabase.warning}`);
      }
    }

    // Migración única: una plantilla de la ejecución de la que se clonan las bases de los grupos.
    let templatePreparation;
    let templatePreparedHash = null;
    if (preparation?.status !== 'failed' && dbNameByGroup.size > 0) {
      const templateStart = Date.now();
      const check = {
        id: 'template-preparation',
        name: 'Plantilla de base de datos migrada una sola vez',
        group: 'calidad',
        actionSuggestion: 'Revisa la conexión a PostgreSQL y las migraciones de Prisma.',
      };
      let error;
      try {
        const runDbName = generateDisposableDbName();
        runDbNames.push(runDbName);
        const steps = planTemplatePreparation({
          runDbName,
          groupDbNames: [...dbNameByGroup.values()],
        });
        const env = buildGroupEnvironment('integracion', { dbName: runDbName });
        const migrated = await runProcess(
          `pnpm --filter backend exec tsx src/test/db/prepare-test-database.ts --template "${env.TEST_DATABASE_URL}"`,
          [],
          { shell: true, env, timeoutMs: 180_000 },
        );
        if (!migrated.ok) throw new Error(migrated.error);
        await cloneFromTemplate(steps, process.env);
        templatePreparedHash = computePrismaMigrationsHash(process.cwd());
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
      templatePreparation = {
        ...check,
        status: error ? 'failed' : 'ok',
        durationMs: Date.now() - templateStart,
        finishedAt: new Date().toISOString(),
        ...(error ? { error } : {}),
      };
      preparationTimings.dbPrepMs = templatePreparation.durationMs;
      console.log(
        `${error ? '✖' : '✔'} [preparacion] ${check.name} (${(templatePreparation.durationMs / 1000).toFixed(1)}s)`,
      );
    }

    if (templatePreparation?.status === 'ok') {
      const currentPrismaHash = computePrismaMigrationsHash(process.cwd());
      const skipMigration = shouldSkipDisposableMigration({
        mode,
        isCi,
        isClean: args.includes('--clean'),
        templatePreparedHash,
        currentPrismaHash,
      });
      if (skipMigration.skip) {
        for (const grp of groups) {
          for (let i = 0; i < grp.steps.length; i += 1) {
            if (grp.steps[i].id === 'disposable-db') {
              grp.steps[i] = {
                ...grp.steps[i],
                skippedByScope: true,
                scopeReason: skipMigration.reason,
              };
            }
          }
        }
      }
    }

    if (preparation?.status === 'failed' || templatePreparation?.status === 'failed') {
      for (const group of groups) {
        for (const check of group.steps) {
          results.set(check, {
            ...check,
            status: 'omitted',
            durationMs: 0,
            reason: 'No se ejecutó: falló la preparación.',
          });
        }
      }
    } else {
      const outcomes = await runGroupsWithLimit(groups, jobs, runGroup, {
        exclusiveIds: EXCLUSIVE_PARALLEL_GROUPS,
      });
      for (const outcome of outcomes) {
        if (!outcome.error) continue;
        for (const check of outcome.group.steps) {
          if (!results.has(check)) {
            results.set(check, {
              ...check,
              status: 'failed',
              durationMs: 0,
              error: `El grupo '${outcome.group.id}' terminó con una excepción: ${
                outcome.error instanceof Error ? outcome.error.message : String(outcome.error)
              }`,
            });
          }
        }
      }
    }

    executedChecks = [
      ...(preparation ? [preparation] : []),
      ...(templatePreparation ? [templatePreparation] : []),
      ...[...results.values()].sort((a, b) => a.order - b.order),
    ];
  } finally {
    await dropDisposableDatabases([...dbNameByGroup.values(), ...runDbNames], process.env);
  }

  const completedAt = new Date().toISOString();
  let budgetText = null;
  try {
    budgetText = fs.readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'perf-budget.json'),
      'utf-8',
    );
  } catch {
    budgetText = null;
  }
  const parsedBudget = parsePerfBudget(budgetText);
  if (parsedBudget.warning) console.warn(`Advertencia: ${parsedBudget.warning}`);
  const timings = computeTimings(executedChecks, parsedBudget.budget, {
    mode,
    repeat,
    repeatScope,
    scopeMode: scopeSummary.mode,
    totalDurationMs: new Date(completedAt).getTime() - new Date(startedAt).getTime(),
  });
  if (parsedBudget.warning) timings.warnings.unshift(parsedBudget.warning);

  let reportObj = createReportJson({
    timings,
    jobs,
    branch: currentBranch,
    headSha: currentHeadSha,
    baseSha: baseBranch,
    mode,
    clean: mode !== 'local' && mode !== 'gate' && args.includes('--clean'),
    repeat,
    repeatScope,
    repeatedTests: changedTests.files,
    scope: scopeSummary,
    ...(testDatabase ? { testDatabase } : {}),
    cleanWorkingTree: isTreeClean,
    startedAt,
    completedAt,
    checks: executedChecks,
  });

  if (rerunContext) {
    reportObj = buildCombinedLocalReport({
      baseReport: rerunContext.baseReport,
      rerunReport: reportObj,
      declaredCauses: rerunContext.declaredCauses,
      plan: rerunContext.rerunPlan,
      fixCommits: rerunContext.fixCommits,
    });
  }

  // Guardar informe según el modo (gate-report.json para 'gate', last-report.json para el resto)
  const outputReportPath = path.join(cacheDir, reportFileFor(mode));
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(outputReportPath, JSON.stringify(reportObj, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`Advertencia: no se pudo escribir en ${outputReportPath}:`, err.message);
  }

  if (isJson) {
    console.log(JSON.stringify(reportObj, null, 2));
  } else {
    console.log(formatReportTable(reportObj));
  }

  process.exit(reportObj.exitCode);
}

// Punto de entrada CLI si se ejecuta directamente
const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(currentFile)) {
  runCli().catch((err) => {
    console.error('Error fatal en verify-pr-local:', err);
    process.exit(1);
  });
}
