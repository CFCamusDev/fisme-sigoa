import { describe, expect, it } from 'vitest';
import {
  buildGraph,
  toPosixPath,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/graph.mjs';
import {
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

describe('affected text references (T-086-04, CA2)', () => {
  const rules = loadRules();

  it('selects the tests that mention the data file', () => {
    const files = {
      'apps/backend/openapi/openapi.test.ts': `
        import path from 'node:path';
        export const specPath = path.resolve(__dirname, 'openapi.json');
      `,
      'apps/backend/src/modules/auth/auth.test.ts': 'export const ok = true;',
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/openapi/openapi.json'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/openapi/openapi.test.ts']);
    expect(res.selection.backendIntegration).toEqual([]);
  });

  it('matches a relative literal against the test folder', () => {
    const files = {
      'apps/backend/src/architecture/dependency-rules.test.ts': `
        import path from 'node:path';
        export const dir = path.resolve(__dirname, '../../test-fixtures/architecture', 'circular');
      `,
      'apps/backend/src/architecture/other.test.ts': 'export const ok = true;',
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: [
        'apps/backend/test-fixtures/architecture/circular/src/modules/sample/domain/first.ts',
      ],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/architecture/dependency-rules.test.ts',
    ]);
  });

  it('matches joined path arguments', () => {
    const files = {
      'apps/backend/src/architecture/budget.test.ts': `
        import path from 'node:path';
        export const p = path.join(repoRoot, 'scripts', 'ci', 'perf-budget.json');
      `,
      'apps/backend/src/architecture/unrelated.test.ts': `
        export const label = 'perf';
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: ['scripts/ci/perf-budget.json'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/architecture/budget.test.ts']);
  });

  it('ignores comments and partial names', () => {
    const files = {
      'apps/backend/src/architecture/comments.test.ts': `
        // openapi.json y perf-budget.json solo en comentario
        /* otro comentario con .env.example */
        export const word = 'example';
        export const dirWord = 'workflows';
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/openapi/openapi.json', '.env.example'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([]);
  });

  it('does not match stack.env.example for .env.example', () => {
    const files = {
      'apps/backend/src/architecture/stack-only.test.ts': `
        export const envFile = 'deploy/stack.env.example';
      `,
      'apps/backend/src/architecture/root-env.test.ts': `
        export const envFile = '.env.example';
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: ['.env.example'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/architecture/root-env.test.ts']);
  });

  it('selects every test for a shared basename', () => {
    const files = {
      'apps/backend/src/architecture/env-a.test.ts': `
        export const files = ['.env.example'];
      `,
      'apps/backend/src/architecture/env-b.test.ts': `
        export const msg = 'falta variable en .env.example del frontend';
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: ['apps/frontend/.env.example'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/architecture/env-a.test.ts',
      'apps/backend/src/architecture/env-b.test.ts',
    ]);
  });

  it('explains the text reference', () => {
    const files = {
      'apps/backend/openapi/openapi.test.ts': `
        export const specPath = 'openapi.json';
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/openapi/openapi.json'],
      graph,
      rules,
    });

    expect(res.explain).toEqual([
      expect.objectContaining({
        target: 'apps/backend/openapi/openapi.test.ts',
        kind: 'text-reference',
        via: 'apps/backend/openapi/openapi.json',
      }),
    ]);
    expect(res.explain[0]?.reason).toMatch(/referencia por texto/i);
    expect(res.explain[0]?.reason).toContain('openapi.json');
  });
});
