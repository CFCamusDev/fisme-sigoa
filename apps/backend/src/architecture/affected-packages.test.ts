import { describe, expect, it } from 'vitest';
import {
  createVirtualContentReader,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/content-reader.mjs';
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

function buildPackageSampleGraph() {
  const files = {
    'apps/backend/src/modules/users/schema.ts': `
      import { z } from 'zod';
      export const schema = z.string();
    `,
    'apps/backend/src/modules/users/schema.test.ts': `
      import { schema } from './schema';
      export const t = schema;
    `,
    'apps/backend/src/modules/catalog/catalog.test.ts': `
      export const ok = true;
    `,
    'apps/frontend/src/features/users/table.tsx': `
      import { useQuery } from '@tanstack/react-query';
      export const Table = () => useQuery;
    `,
    'apps/frontend/src/features/users/table.test.tsx': `
      import { Table } from './table';
      export const t = Table;
    `,
    'apps/backend/src/architecture/scripts.test.ts': `
      import fs from 'node:fs';
      export const raw = fs.readFileSync('package.json', 'utf8');
    `,
  };
  return buildGraph({
    root: '/repo',
    files: Object.keys(files),
    host: createVirtualHost(files),
  });
}

describe('affected package.json rules (T-086-08b, CA6)', () => {
  const rules = loadRules();

  it('selects the importers of an added dependency', () => {
    const graph = buildPackageSampleGraph();
    const contentReader = createVirtualContentReader({
      base: {
        'apps/backend/package.json': JSON.stringify({
          name: 'backend',
          dependencies: { express: '^5.0.0' },
        }),
      },
      head: {
        'apps/backend/package.json': JSON.stringify({
          name: 'backend',
          dependencies: { express: '^5.0.0', zod: '^4.0.0' },
        }),
      },
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/package.json', 'pnpm-lock.yaml'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/modules/users/schema.test.ts']);
    expect(res.selection.frontend).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
    expect(res.explain.some((item: { kind?: string }) => item.kind === 'dependency')).toBe(true);
  });

  it('selects the importers of a changed version and triggers e2e for frontend imports', () => {
    const graph = buildPackageSampleGraph();
    const contentReader = createVirtualContentReader({
      base: {
        'apps/frontend/package.json': JSON.stringify({
          name: 'frontend',
          dependencies: { '@tanstack/react-query': '^5.0.0' },
        }),
      },
      head: {
        'apps/frontend/package.json': JSON.stringify({
          name: 'frontend',
          dependencies: { '@tanstack/react-query': '^5.10.0' },
        }),
      },
    });

    const res = selectAffected({
      changedFiles: ['apps/frontend/package.json'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.frontend).toEqual(['apps/frontend/src/features/users/table.test.tsx']);
    expect(res.selection.backendUnit).toEqual([]);
    expect(res.selection.e2e.scope).toBe('full');
  });

  it('ignores script and lint-staged changes for product tests', () => {
    const graph = buildPackageSampleGraph();
    const contentReader = createVirtualContentReader({
      base: {
        'package.json': JSON.stringify({
          name: 'root',
          scripts: { lint: 'eslint .' },
          'lint-staged': { '*.ts': ['eslint --fix'] },
        }),
      },
      head: {
        'package.json': JSON.stringify({
          name: 'root',
          scripts: { lint: 'eslint .', custom: 'echo hi' },
          'lint-staged': { '*.ts': ['eslint --fix', 'prettier --write'] },
        }),
      },
    });

    expect(classifyFile('package.json', rules).kind).toBe('package');

    const res = selectAffected({
      changedFiles: ['package.json'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.frontend).toEqual([]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('selects the tests that mention package.json (D3)', () => {
    const graph = buildPackageSampleGraph();
    const contentReader = createVirtualContentReader({
      base: {
        'package.json': JSON.stringify({ name: 'root', scripts: { lint: 'eslint .' } }),
      },
      head: {
        'package.json': JSON.stringify({
          name: 'root',
          scripts: { lint: 'eslint .', extra: 'node x.mjs' },
        }),
      },
    });

    const res = selectAffected({
      changedFiles: ['package.json'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/architecture/scripts.test.ts']);
  });

  it('runs everything for a base tool', () => {
    const graph = buildPackageSampleGraph();
    for (const tool of [
      'typescript',
      'vitest',
      '@vitest/coverage-v8',
      'prisma',
      'react',
      'eslint',
    ]) {
      const contentReader = createVirtualContentReader({
        base: {
          'package.json': JSON.stringify({ devDependencies: { [tool]: '^1.0.0' } }),
        },
        head: {
          'package.json': JSON.stringify({ devDependencies: { [tool]: '^2.0.0' } }),
        },
      });
      const res = selectAffected({
        changedFiles: ['package.json'],
        graph,
        rules,
        contentReader,
      });

      expect(res.mode).toBe('all');
      expect(res.allReason?.code).toBe('base-tool');
      expect(res.allReason?.file).toBe('package.json');
    }
  });

  it('runs everything for overrides and package manager', () => {
    const graph = buildPackageSampleGraph();

    const overridesReader = createVirtualContentReader({
      base: {
        'package.json': JSON.stringify({ pnpm: { overrides: { effect: '^3.20.0' } } }),
      },
      head: {
        'package.json': JSON.stringify({ pnpm: { overrides: { effect: '^3.22.1' } } }),
      },
    });
    const overridesRes = selectAffected({
      changedFiles: ['package.json'],
      graph,
      rules,
      contentReader: overridesReader,
    });
    expect(overridesRes.mode).toBe('all');
    expect(overridesRes.allReason?.code).toBe('base-tool');

    const pmReader = createVirtualContentReader({
      base: {
        'package.json': JSON.stringify({ packageManager: 'pnpm@10.7.0' }),
      },
      head: {
        'package.json': JSON.stringify({ packageManager: 'pnpm@10.8.0' }),
      },
    });
    const pmRes = selectAffected({
      changedFiles: ['package.json'],
      graph,
      rules,
      contentReader: pmReader,
    });
    expect(pmRes.mode).toBe('all');
    expect(pmRes.allReason?.code).toBe('base-tool');
  });

  it('runs everything for a lockfile without package.json', () => {
    const graph = buildPackageSampleGraph();
    const res = selectAffected({
      changedFiles: ['pnpm-lock.yaml'],
      graph,
      rules,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason?.code).toBe('global-trigger');
    expect(res.allReason?.file).toBe('pnpm-lock.yaml');
  });

  it('runs everything for invalid json', () => {
    const graph = buildPackageSampleGraph();
    const contentReader = createVirtualContentReader({
      base: { 'package.json': '{"name":"root"}' },
      head: { 'package.json': '{ invalid json' },
    });

    const res = selectAffected({
      changedFiles: ['package.json'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason?.code).toBe('base-tool');
    expect(res.allReason?.file).toBe('package.json');
  });

  it('propagates dependency changes across composition roots to public routes and entrypoints', () => {
    const files = {
      'apps/backend/src/modules/auth/signer.ts': `
        import * as jose from 'jose';
        export const sign = () => jose;
      `,
      'apps/backend/src/routes.ts': `
        import { sign } from './modules/auth/signer';
        export const routes = [sign];
      `,
      'apps/backend/src/routes.test.ts': `
        import { routes } from './routes';
        export const t = routes;
      `,
      'apps/backend/src/modules/auth/public.routes.integration.test.ts': `
        import { routes } from '../../routes';
        export const t = routes;
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });
    const contentReader = createVirtualContentReader({
      base: {
        'apps/backend/package.json': JSON.stringify({
          name: 'backend',
          dependencies: { jose: '6.2.17' },
        }),
      },
      head: {
        'apps/backend/package.json': JSON.stringify({
          name: 'backend',
          dependencies: { jose: '6.2.18' },
        }),
      },
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/package.json'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toContain('apps/backend/src/routes.test.ts');
    expect(res.selection.backendIntegration).toContain(
      'apps/backend/src/modules/auth/public.routes.integration.test.ts',
    );
  });
});
