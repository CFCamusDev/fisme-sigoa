import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildPassCacheKey,
  computeJobPassHash,
  formatPassCacheSummary,
  globToRegExp,
  loadJobInputsConfig,
  shouldUsePassCache,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/job-pass-cache.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');

describe('job-pass-cache (HU-090, CA10)', () => {
  it('computes stable hashes and never skips on push or force-all', () => {
    const inputsConfig = loadJobInputsConfig();
    const lines = [
      { mode: '100644', oid: 'aaa111', path: 'pnpm-lock.yaml' },
      { mode: '100644', oid: 'bbb222', path: 'apps/frontend/src/App.tsx' },
      { mode: '100644', oid: 'ccc333', path: 'docs/historias.md' },
    ];

    const h1 = computeJobPassHash({
      job: 'unitarias',
      inputsConfig,
      lsFilesLines: lines,
    });
    const h2 = computeJobPassHash({
      job: 'unitarias',
      inputsConfig,
      lsFilesLines: [...lines].reverse(),
    });
    expect(h1.hash).toBe(h2.hash);
    expect(buildPassCacheKey({ job: 'unitarias', hash: h1.hash })).toMatch(/^pass-unitarias-/);
    expect(formatPassCacheSummary({ runId: '42', hash: h1.hash })).toContain(
      'aprobado por caché (run #42, hash ',
    );

    // docs/historias.md no afecta a unitarias
    const h3 = computeJobPassHash({
      job: 'unitarias',
      inputsConfig,
      lsFilesLines: [
        { mode: '100644', oid: 'aaa111', path: 'pnpm-lock.yaml' },
        { mode: '100644', oid: 'bbb222', path: 'apps/frontend/src/App.tsx' },
        { mode: '100644', oid: 'ddd444', path: 'docs/historias.md' },
      ],
    });
    expect(h3.hash).toBe(h1.hash);

    expect(shouldUsePassCache({ eventName: 'push', headRef: 'develop', labels: [] })).toBe(false);
    expect(
      shouldUsePassCache({ eventName: 'pull_request', headRef: 'release/1.0.0', labels: [] }),
    ).toBe(false);
    expect(
      shouldUsePassCache({
        eventName: 'pull_request',
        headRef: 'feature/HU-090',
        labels: ['force-all'],
      }),
    ).toBe(false);
    expect(
      shouldUsePassCache({
        eventName: 'pull_request',
        headRef: 'feature/HU-090',
        labels: [],
      }),
    ).toBe(true);
  });

  it('declares every input a job reads', () => {
    const inputsConfig = loadJobInputsConfig();
    const expectedByJob: Record<string, string[]> = {
      estaticas: [
        '.github/workflows/pr-checks.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'scripts/ci/check-e2e-map.mjs',
        'apps/backend/src/server.ts',
        'apps/frontend/src/main.tsx',
        'packages/shared/src/index.ts',
      ],
      unitarias: [
        '.github/workflows/pr-checks.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'packages/shared/src/index.ts',
        'apps/frontend/src/App.tsx',
        'apps/backend/src/server.ts',
        'scripts/ci/check-perf-budget.mjs',
        'scripts/ci/affected/audit.mjs',
      ],
      integracion: [
        '.github/workflows/pr-checks.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'packages/shared/src/index.ts',
        'apps/backend/prisma/schema.prisma',
      ],
      aislamiento: [
        '.github/workflows/pr-checks.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'packages/shared/src/index.ts',
        'apps/backend/src/test/db/worker-isolation.integration.test.ts',
        'apps/frontend/e2e/worker-isolation.spec.ts',
      ],
      'e2e-shards': [
        '.github/workflows/pr-checks.yml',
        '.github/actions/playwright-browsers/action.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'packages/shared/src/index.ts',
        'apps/backend/src/server.ts',
        'apps/frontend/e2e/login.spec.ts',
      ],
      seguridad: [
        '.github/workflows/pr-checks.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'package.json',
        'apps/backend/package.json',
      ],
      imagenes: [
        '.github/workflows/pr-checks.yml',
        'pnpm-lock.yaml',
        '.nvmrc',
        'docker-compose.prod.yml',
        'apps/backend/Dockerfile',
        'scripts/ci/smoke-image.sh',
      ],
    };

    for (const [job, requiredPaths] of Object.entries(expectedByJob)) {
      const patterns = inputsConfig.jobs[job]?.inputs ?? [];
      const regexes = patterns.map((p: string) => globToRegExp(p));
      for (const reqPath of requiredPaths) {
        const covered = regexes.some((re: RegExp) => re.test(reqPath));
        expect(covered, `${job} debe declarar entrada para ${reqPath}`).toBe(true);
      }
    }
  });

  it('keeps required job names unchanged', () => {
    const workflow = fs.readFileSync(
      path.join(repoRoot, '.github', 'workflows', 'pr-checks.yml'),
      'utf8',
    );
    expect(workflow).toMatch(/name:\s*Rama y título del PR/);
    expect(workflow).toMatch(/name:\s*Lint, tipos, pruebas y build/);
    expect(workflow).toMatch(/name:\s*Auditoría de dependencias/);
    expect(workflow).toMatch(/name:\s*Pruebas end-to-end \(Playwright\)/);
  });
});
