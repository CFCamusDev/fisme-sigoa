#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPrChangedFiles, normalizeRepoPath } from './changed-files.mjs';

/**
 * Alcance que obliga a ejecutar las validaciones de Docker / PDF / BD (HU-078, HU-088).
 * Única fuente de verdad compartida entre `verify-pr-local.mjs` y el job `imagenes` del CI.
 * @param {string} file ruta con separadores / (relativa a la raíz del repositorio)
 * @returns {boolean}
 */
export function touchesImageOrPdfScope(file) {
  const normalized = normalizeRepoPath(file);
  const baseName = normalized.slice(normalized.lastIndexOf('/') + 1);
  return (
    baseName.startsWith('Dockerfile') ||
    baseName === '.dockerignore' ||
    baseName.startsWith('docker-compose') ||
    normalized === 'apps/frontend/nginx.conf' ||
    normalized === 'apps/frontend/security-headers.conf' ||
    normalized.startsWith('deploy/') ||
    normalized === 'pnpm-lock.yaml' ||
    normalized === 'scripts/ci/smoke-image.sh' ||
    normalized === 'scripts/ci/smoke-fresh-deploy.sh' ||
    normalized.startsWith('apps/backend/prisma/') ||
    normalized.startsWith('apps/backend/src/seed') ||
    normalized.startsWith('apps/backend/src/shared/pdf/') ||
    normalized.startsWith('apps/backend/src/shared/branding/') ||
    normalized === 'docs/despliegue.md'
  );
}

/**
 * Decide si el job de imágenes del CI debe ejecutarse completo o omitirse por alcance.
 * @param {{ eventName?: string, baseRef?: string, labels?: string[], changedFiles?: string[] | null, diffError?: string | null }} input
 * @returns {{ run: boolean, reason: string }}
 */
export function decideImageJobScope({ eventName, baseRef, labels = [], changedFiles, diffError }) {
  if (eventName !== 'pull_request') {
    return { run: true, reason: `Evento '${eventName || 'desconocido'}' ejecuta imágenes completo.` };
  }
  if (baseRef === 'main') {
    return { run: true, reason: 'PR hacia main (release/hotfix): ejecución completa.' };
  }
  if (Array.isArray(labels) && labels.includes('force-all')) {
    return { run: true, reason: 'Etiqueta force-all activa: ejecución completa.' };
  }
  if (diffError || !Array.isArray(changedFiles)) {
    return {
      run: true,
      reason: 'No se pudo calcular el diff del PR: ejecución completa por seguridad.',
    };
  }
  const touches = changedFiles.map(normalizeRepoPath).filter(Boolean).some(touchesImageOrPdfScope);
  if (touches) {
    return { run: true, reason: 'El diff modifica archivos dentro del alcance de imágenes o PDF.' };
  }
  return { run: false, reason: 'omitido por alcance' };
}

function parseLabels(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return String(raw)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

function main() {
  const eventName = process.env.GITHUB_EVENT_NAME ?? '';
  const baseRef = process.env.GITHUB_BASE_REF ?? '';
  const labels = parseLabels(process.env.PR_LABELS);

  let changedFiles = null;
  let diffError = null;
  if (eventName === 'pull_request' && baseRef !== 'main' && !labels.includes('force-all')) {
    try {
      const entries = fetchPrChangedFiles({
        repo: process.env.GITHUB_REPOSITORY ?? '',
        prNumber: process.env.PR_NUMBER ?? '',
      });
      changedFiles = entries.map((e) => e.filename);
    } catch (error) {
      diffError = error instanceof Error ? error.message : String(error);
    }
  }

  const decision = decideImageJobScope({ eventName, baseRef, labels, changedFiles, diffError });
  console.log(`[image-scope] run=${decision.run} · ${decision.reason}`);

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `run=${decision.run}\nreason=${decision.reason}\n`,
      'utf8',
    );
  }
  if (!decision.run && process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Imágenes Docker\n- Estado: **omitido por alcance** (el PR no toca Dockerfile, compose, deploy, Prisma, seed, PDF ni lockfile).\n`,
      'utf8',
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
