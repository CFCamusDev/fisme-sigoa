import { describe, expect, it } from 'vitest';
import {
  createVirtualContentReader,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/content-reader.mjs';
import {
  toPosixPath,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/graph.mjs';
import {
  classifyFile,
  loadRules,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/rules.mjs';
import {
  selectAffected,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/select.mjs';
import {
  applyScopeToPlan,
  buildExecutionPlan,
  buildScopeSummary,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/verify-pr-local.mjs';
import { buildVirtualRepoGraph } from './affected-test-helpers.js';

describe('affected rules matrix and precedence (T-086-10)', () => {
  const rules = loadRules();

  it('enforces classification precedence across overlapping patterns', () => {
    expect(classifyFile('apps/backend/src/test/db/worker-databases.test.ts', rules).kind).toBe(
      'test',
    );
    expect(classifyFile('apps/backend/src/test/db/worker-databases.ts', rules)).toEqual({
      kind: 'startup',
      scope: 'backend',
      reason: expect.any(String),
    });
    expect(classifyFile('apps/frontend/scripts/check-design-tokens.test.mjs', rules)).toEqual({
      kind: 'test',
      scope: 'frontend',
    });
    expect(classifyFile('apps/frontend/scripts/check-design-tokens.mjs', rules)).toEqual({
      kind: 'frontend',
      scope: 'frontend',
    });
    expect(classifyFile('scripts/ci/affected/rules.json', rules).kind).toBe('referenceData');
    expect(classifyFile('scripts/ci/affected/select.mjs', rules).kind).toBe('code');
    expect(classifyFile('scripts/perf/README.md', rules).kind).toBe('inert');
  });

  it('gives destructive migration, base tool and unknown file precedence over scoped changes', () => {
    const graph = buildVirtualRepoGraph({
      'apps/backend/openapi/openapi.test.ts': `export const s = 'openapi.json';`,
    });

    const destructiveWins = selectAffected({
      changedFiles: [
        'docs/historias.md',
        'apps/backend/openapi/openapi.json',
        'apps/backend/prisma/migrations/20261130000010_drop/migration.sql',
      ],
      graph,
      rules,
      contentReader: createVirtualContentReader({
        head: {
          'apps/backend/prisma/schema.prisma': 'model User { id String @id }',
          'apps/backend/prisma/migrations/20261130000010_drop/migration.sql':
            'ALTER TABLE "User" DROP COLUMN "name";',
        },
      }),
    });
    expect(destructiveWins.mode).toBe('all');
    expect(destructiveWins.allReason?.code).toBe('destructive-migration');

    const unknownWins = selectAffected({
      changedFiles: ['.github/workflows/pr-checks.yml', 'eslint.config.mjs', 'new-file.xyz'],
      graph,
      rules,
    });
    expect(unknownWins.mode).toBe('all');
    expect(unknownWins.allReason?.code).toBe('unknown-file');
    expect(unknownWins.allReason?.file).toBe('new-file.xyz');

    const baseToolWins = selectAffected({
      changedFiles: ['apps/backend/openapi/openapi.json', 'package.json'],
      graph,
      rules,
      contentReader: createVirtualContentReader({
        base: { 'package.json': JSON.stringify({ devDependencies: { typescript: '6.0.0' } }) },
        head: { 'package.json': JSON.stringify({ devDependencies: { typescript: '6.0.3' } }) },
      }),
    });
    expect(baseToolWins.mode).toBe('all');
    expect(baseToolWins.allReason?.code).toBe('base-tool');
  });

  it('combines mixed diffs (code + workflow + package + data) and explains every reason', () => {
    const graph = buildVirtualRepoGraph({
      'apps/backend/src/modules/users/service.ts': 'export const svc = 1;',
      'apps/backend/src/modules/users/service.test.ts': `
        import { svc } from './service';
        export const t = svc;
      `,
      'apps/backend/src/routes.ts': `
        import { svc } from './modules/users/service';
        export const routes = [svc];
      `,
      'apps/backend/src/app.ts': `
        import { routes } from './routes';
        export const app = { routes };
      `,
      'apps/backend/src/test/db/worker-isolation.integration.test.ts': `
        import { app } from '../../app';
        export const t = app;
      `,
      'apps/backend/src/architecture/pr-checks-workflow.test.ts': `
        export const wf = '.github/workflows/pr-checks.yml';
      `,
      'apps/backend/openapi/openapi.test.ts': `
        export const spec = 'openapi.json';
      `,
      'apps/frontend/src/features/users/form.tsx': `
        import { z } from 'zod';
        export const schema = z.string();
      `,
      'apps/frontend/src/features/users/form.test.tsx': `
        import { schema } from './form';
        export const t = schema;
      `,
    });

    const contentReader = createVirtualContentReader({
      base: {
        'apps/frontend/package.json': JSON.stringify({ dependencies: { zod: '^3.25.0' } }),
      },
      head: {
        'apps/frontend/package.json': JSON.stringify({ dependencies: { zod: '^4.0.0' } }),
      },
    });

    const res = selectAffected({
      changedFiles: [
        'apps/backend/src/routes.ts',
        '.github/workflows/pr-checks.yml',
        'apps/backend/openapi/openapi.json',
        'apps/frontend/package.json',
      ],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.scopes).toEqual({
      tests: true,
      staticFull: true,
      deploy: false,
      frontend: false,
      workflows: true,
      prismaTypes: false,
    });
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/openapi/openapi.test.ts',
      'apps/backend/src/architecture/pr-checks-workflow.test.ts',
    ]);
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/test/db/worker-isolation.integration.test.ts',
    ]);
    expect(res.selection.frontend).toEqual(['apps/frontend/src/features/users/form.test.tsx']);
    expect(res.selection.e2e.scope).toBe('full');

    const kinds = new Set(res.explain.map((item: { kind?: string }) => item.kind).filter(Boolean));
    expect(kinds.has('composition')).toBe(true);
    expect(kinds.has('text-reference')).toBe(true);
    expect(kinds.has('dependency')).toBe(true);
  });

  it('keeps full execution for --force-all and CI regardless of scopes', () => {
    const plan = buildExecutionPlan('full');
    const partialSelection = {
      mode: 'affected',
      reason: 'Solo workflow',
      allReason: null,
      scopes: {
        tests: false,
        staticFull: true,
        deploy: false,
        frontend: false,
        workflows: true,
        prismaTypes: false,
      },
      selection: {
        backendUnit: [],
        backendIntegration: [],
        frontend: [],
        shared: [],
        e2e: { scope: 'none', reason: 'Sin E2E' },
        staticFiles: [],
      },
      totals: {
        backendUnit: { selected: 0, total: 10 },
        backendIntegration: { selected: 0, total: 5 },
        frontend: { selected: 0, total: 8 },
        shared: { selected: 0, total: 2 },
      },
      explain: [],
    };

    const forcedPlan = applyScopeToPlan(plan, partialSelection, {
      forceAll: true,
      changedFiles: ['.github/workflows/pr-checks.yml'],
    });
    const ciPlan = applyScopeToPlan(plan, partialSelection, {
      ci: true,
      changedFiles: ['.github/workflows/pr-checks.yml'],
    });

    for (const steps of [forcedPlan, ciPlan]) {
      expect(
        steps.every(
          (s: { scopedCommand?: string; skippedByScope?: boolean }) =>
            !s.scopedCommand && !s.skippedByScope,
        ),
      ).toBe(true);
    }

    expect(buildScopeSummary(partialSelection, { forceAll: true })).toMatchObject({
      mode: 'all',
      forced: true,
    });
    expect(buildScopeSummary(partialSelection, { ci: true })).toMatchObject({
      mode: 'all',
      forced: true,
    });
  });

  it('normalizes Windows backslash paths with toPosixPath', () => {
    const graph = buildVirtualRepoGraph({
      'apps/backend/src/modules/users/service.ts': 'export const s = 1;',
      'apps/backend/src/modules/users/service.test.ts': `
        import { s } from './service';
        export const t = s;
      `,
    });

    expect(toPosixPath('apps\\backend\\src\\modules\\users\\service.ts')).toBe(
      'apps/backend/src/modules/users/service.ts',
    );
    expect(classifyFile('apps\\frontend\\vite.config.ts', rules).kind).toBe('frontend');

    const res = selectAffected({
      changedFiles: [
        'apps\\backend\\src\\modules\\users\\service.ts',
        '.github\\workflows\\pr-checks.yml',
      ],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.scopes.workflows).toBe(true);
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/modules/users/service.test.ts']);
  });
});
