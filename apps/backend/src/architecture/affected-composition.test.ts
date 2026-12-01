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

function buildCompositionGraph() {
  const files = {
    'apps/backend/src/modules/alpha/service.ts': 'export const alpha = 1;',
    'apps/backend/src/modules/alpha/service.test.ts': `
      import { alpha } from './service';
      export const t = alpha;
    `,
    'apps/backend/src/modules/alpha/alpha.integration.test.ts': `
      import { app } from '../../app';
      export const t = app;
    `,
    'apps/backend/src/modules/beta/service.ts': 'export const beta = 2;',
    'apps/backend/src/modules/beta/service.test.ts': `
      import { beta } from './service';
      export const t = beta;
    `,
    'apps/backend/src/routes.ts': `
      import { alpha } from './modules/alpha/service';
      import { beta } from './modules/beta/service';
      export const routes = [alpha, beta];
    `,
    'apps/backend/src/routes.test.ts': `
      import { routes } from './routes';
      export const t = routes;
    `,
    'apps/backend/src/app.ts': `
      import { routes } from './routes';
      export const app = { routes };
    `,
    'apps/backend/src/test/db/worker-isolation.integration.test.ts': `
      import { app } from '../../app';
      export const t = app;
    `,
    'apps/backend/src/server.ts': `
      import { app } from './app';
      export const server = { app };
    `,
    'apps/backend/src/server.test.ts': `
      import { server } from './server';
      export const t = server;
    `,
  };
  return buildGraph({
    root: '/repo',
    files: Object.keys(files),
    host: createVirtualHost(files),
  });
}

describe('affected composition chain (T-086-05, CA8)', () => {
  const rules = loadRules();

  it('selects tests importing app and server for a routes change', () => {
    const graph = buildCompositionGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/src/routes.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/routes.test.ts',
      'apps/backend/src/server.test.ts',
    ]);
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/alpha/alpha.integration.test.ts',
      'apps/backend/src/test/db/worker-isolation.integration.test.ts',
    ]);
    const compositionExplain = res.explain.find(
      (item: { target: string }) =>
        item.target === 'apps/backend/src/test/db/worker-isolation.integration.test.ts',
    );
    expect(compositionExplain?.kind).toBe('composition');
  });

  it('selects tests importing server for an app change', () => {
    const graph = buildCompositionGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/src/app.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/server.test.ts']);
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/alpha/alpha.integration.test.ts',
      'apps/backend/src/test/db/worker-isolation.integration.test.ts',
    ]);
    expect(res.selection.backendUnit).not.toContain('apps/backend/src/routes.test.ts');
  });

  it('keeps a module change out of the composition tests', () => {
    const graph = buildCompositionGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/src/modules/alpha/service.ts'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual(['apps/backend/src/modules/alpha/service.test.ts']);
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/alpha/alpha.integration.test.ts',
    ]);
    expect(res.selection.backendUnit).not.toContain('apps/backend/src/routes.test.ts');
    expect(res.selection.backendUnit).not.toContain('apps/backend/src/server.test.ts');
    expect(res.selection.backendIntegration).not.toContain(
      'apps/backend/src/test/db/worker-isolation.integration.test.ts',
    );
  });

  it('does not grow the selection of a typical module change and selects subprocess orchestrators', () => {
    const files = {
      'apps/backend/src/modules/users/application/bootstrap-admin.ts':
        'export const bootstrapAdmin = () => true;',
      'apps/backend/src/modules/users/application/bootstrap-admin.test.ts': `
        import { bootstrapAdmin } from './bootstrap-admin';
        export const t = bootstrapAdmin;
      `,
      'apps/backend/src/modules/parameters/infrastructure/http/program.routes.integration.test.ts': `
        import { app } from '../../../../app';
        export const t = app;
      `,
      'apps/backend/src/routes.ts': `
        import { bootstrapAdmin } from './modules/users/application/bootstrap-admin';
        export const routes = [bootstrapAdmin];
      `,
      'apps/backend/src/app.ts': `
        import { routes } from './routes';
        export const app = { routes };
      `,
      'apps/backend/src/test/db/worker-isolation.integration.test.ts': `
        const backendRoot = '../../../';
        const subset = [
          'src/modules/parameters/infrastructure/http/program.routes.integration.test.ts',
        ];
        export const args = [backendRoot, subset];
      `,
      'apps/backend/src/architecture/sample-fixture.test.ts': `
        const example = 'apps/backend/src/modules/users/application/bootstrap-admin.test.ts';
        export const ref = example;
      `,
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const moduleRes = selectAffected({
      changedFiles: ['apps/backend/src/modules/users/application/bootstrap-admin.ts'],
      graph,
      rules,
    });
    expect(moduleRes.mode).toBe('affected');
    expect(moduleRes.selection.backendUnit).toEqual([
      'apps/backend/src/modules/users/application/bootstrap-admin.test.ts',
    ]);
    expect(moduleRes.selection.backendIntegration).toEqual([]);

    const routesRes = selectAffected({
      changedFiles: ['apps/backend/src/routes.ts'],
      graph,
      rules,
    });
    expect(routesRes.mode).toBe('affected');
    expect(routesRes.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/parameters/infrastructure/http/program.routes.integration.test.ts',
      'apps/backend/src/test/db/worker-isolation.integration.test.ts',
    ]);
  });
});
