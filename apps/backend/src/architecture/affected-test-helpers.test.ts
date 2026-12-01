import { describe, expect, it } from 'vitest';
import {
  buildGraph,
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

function createVirtualHost(files: Record<string, string>) {
  const normalized = new Map<string, string>();
  for (const [key, value] of Object.entries(files)) {
    normalized.set(toPosixPath(key), value);
  }
  return {
    fileExists(filePath: string) {
      return normalized.has(toPosixPath(filePath));
    },
    readFile(filePath: string) {
      return normalized.get(toPosixPath(filePath));
    },
  };
}

function buildHelperGraph() {
  const files = {
    'apps/backend/src/test/factories/catalog.ts': 'export const buildCatalog = () => ({});',
    'apps/backend/src/test/factories/unused.ts': 'export const unusedHelper = () => ({});',
    'apps/backend/src/test/db/use-test-database.ts': 'export const useTestDatabase = () => {};',
    'apps/backend/src/test/db/worker-databases.test.ts': `
      import { useTestDatabase } from './use-test-database';
      export const t = useTestDatabase;
    `,
    'apps/backend/src/test/e2e/e2e-seeder.ts': 'export const seedE2E = () => {};',
    'apps/backend/src/modules/catalog/catalog.integration.test.ts': `
      import { buildCatalog } from '../../test/factories/catalog';
      export const t = buildCatalog;
    `,
    'apps/backend/src/modules/users/users.test.ts': 'export const t = true;',
    'apps/frontend/src/test/msw/handlers.ts': 'export const handlers = [];',
    'apps/frontend/src/test/msw/server.ts': `
      import { handlers } from './handlers';
      export const server = { handlers };
    `,
    'apps/frontend/src/test/setup.ts': `
      import { server } from './msw/server';
      export const setup = server;
    `,
    'apps/frontend/src/test/catalog-fixtures.ts': 'export const fixture = {};',
    'apps/frontend/src/features/catalog/catalog-page.test.tsx': `
      import { fixture } from '../../test/catalog-fixtures';
      export const t = fixture;
    `,
    'apps/frontend/src/features/users/users-page.test.tsx': 'export const t = true;',
    'apps/frontend/e2e/support/seeder.ts': 'export const e2eHelper = true;',
    'apps/frontend/e2e/catalog.spec.ts': `
      import { e2eHelper } from './support/seeder';
      export const s = e2eHelper;
    `,
  };
  return buildGraph({
    root: '/repo',
    files: Object.keys(files),
    host: createVirtualHost(files),
  });
}

describe('affected test helpers rules (T-086-06, CA4)', () => {
  const rules = loadRules();

  it('selects only the importers of a factory', () => {
    const graph = buildHelperGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/src/test/factories/catalog.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/catalog/catalog.integration.test.ts',
    ]);
    expect(res.selection.backendUnit).toEqual([]);
    expect(res.selection.frontend).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('does not widen for a new helper without importers', () => {
    const graph = buildHelperGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/src/test/factories/unused.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([]);
    expect(res.selection.backendIntegration).toEqual([]);
    expect(res.selection.frontend).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('widens the frontend for setup files', () => {
    const graph = buildHelperGraph();
    expect(classifyFile('apps/frontend/src/test/setup.ts', rules)).toEqual({
      kind: 'startup',
      scope: 'frontend',
      reason: expect.any(String),
    });

    const res = selectAffected({
      changedFiles: ['apps/frontend/src/test/setup.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.frontend).toEqual([
      'apps/frontend/src/features/catalog/catalog-page.test.tsx',
      'apps/frontend/src/features/users/users-page.test.tsx',
    ]);
    expect(res.selection.backendUnit).toEqual([]);
    expect(res.selection.backendIntegration).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
    expect(res.explain.some((item: { kind?: string }) => item.kind === 'startup')).toBe(true);
  });

  it('widens the backend for test db files without touching the frontend', () => {
    const graph = buildHelperGraph();
    expect(classifyFile('apps/backend/src/test/db/use-test-database.ts', rules).kind).toBe(
      'startup',
    );
    expect(classifyFile('apps/backend/src/test/db/worker-databases.test.ts', rules).kind).toBe(
      'test',
    );

    const res = selectAffected({
      changedFiles: ['apps/backend/src/test/db/use-test-database.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/modules/users/users.test.ts',
      'apps/backend/src/test/db/worker-databases.test.ts',
    ]);
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/catalog/catalog.integration.test.ts',
    ]);
    expect(res.selection.frontend).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('widens through the msw server imported by setup', () => {
    const graph = buildHelperGraph();
    const res = selectAffected({
      changedFiles: ['apps/frontend/src/test/msw/handlers.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.frontend).toEqual([
      'apps/frontend/src/features/catalog/catalog-page.test.tsx',
      'apps/frontend/src/features/users/users-page.test.tsx',
    ]);
    expect(res.selection.backendUnit).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('does not trigger e2e for frontend test helpers', () => {
    const graph = buildHelperGraph();
    const res = selectAffected({
      changedFiles: ['apps/frontend/src/test/catalog-fixtures.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.frontend).toEqual([
      'apps/frontend/src/features/catalog/catalog-page.test.tsx',
    ]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('triggers e2e for backend e2e seeders', () => {
    const graph = buildHelperGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/src/test/e2e/e2e-seeder.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.e2e.scope).toBe('full');
  });
});
