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
  loadRules,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/rules.mjs';
import {
  analyzeAdditiveRoutesMount,
  diffLines,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/routes-diff.mjs';
import {
  selectAffected,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/select.mjs';

const ROUTES = 'apps/backend/src/routes.ts';

const BASE_ROUTES = `import express from 'express';
import {
  AlphaController,
  createAlphaModule,
  createAlphaRouter,
} from './modules/alpha/index.js';

export function setupAppRoutes(app: Express, deps: Deps): void {
  const alphaModule = createAlphaModule({
    dbProvider: deps.dbProvider,
  });
  app.use(
    '/alpha-items',
    createAlphaRouter({
      controller: new AlphaController({
        listUseCase: alphaModule.list,
      }),
      authenticate: authServices.authenticate,
    }),
  );
}
`;

const GAMMA_IMPORT = `import {
  GammaController,
  createGammaModule,
  createGammaRouter,
} from './modules/gamma/index.js';
`;

const GAMMA_MOUNT = `
  const gammaModule = createGammaModule({
    dbProvider: deps.dbProvider,
    permissionChecker: authorizationServices.authorizer,
  });
  app.use(
    '/gamma-items',
    createGammaRouter({
      controller: new GammaController({
        registerUseCase: gammaModule.register,
      }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );
`;

function withGamma(base: string, options: { importText?: string; mountText?: string } = {}) {
  const importText = options.importText ?? GAMMA_IMPORT;
  const mountText = options.mountText ?? GAMMA_MOUNT;
  return base
    .replace(
      "} from './modules/alpha/index.js';\n",
      `} from './modules/alpha/index.js';\n${importText}`,
    )
    .replace('  );\n}\n', `  );\n${mountText}}\n`);
}

describe('routes.ts additive mount analysis (HU-094, CA3)', () => {
  it('recognizes an import, a module construction and a router mount as additive', () => {
    const result = analyzeAdditiveRoutesMount({
      baseText: BASE_ROUTES,
      headText: withGamma(BASE_ROUTES),
    });
    expect(result).toEqual({
      additive: true,
      moduleDir: 'gamma',
      route: '/gamma-items',
      imported: ['GammaController', 'createGammaModule', 'createGammaRouter'],
    });
  });

  it('accepts a single-line import and a mount without module construction', () => {
    const result = analyzeAdditiveRoutesMount({
      baseText: BASE_ROUTES,
      headText: withGamma(BASE_ROUTES, {
        importText: "import { createGammaRouter } from './modules/gamma/index.js';\n",
        mountText: `  app.use('/gamma-items', createGammaRouter({ authenticate: authServices.authenticate }));\n`,
      }),
    });
    expect(result.additive).toBe(true);
    expect(result.moduleDir).toBe('gamma');
  });

  it('computes added and removed lines with their positions', () => {
    expect(diffLines('a\nb\nc', 'a\nx\nb\nc')).toEqual({
      added: [{ index: 1, text: 'x' }],
      removed: [],
      newLines: ['a', 'x', 'b', 'c'],
    });
    const modified = diffLines('a\nb\nc', 'a\nB\nc');
    expect(modified.removed).toEqual([{ index: 1, text: 'b' }]);
    expect(modified.added).toEqual([{ index: 1, text: 'B' }]);
  });

  it('rejects a removed or modified line and names it', () => {
    const modified = withGamma(BASE_ROUTES).replace("'/alpha-items'", "'/alpha-things'");
    const result = analyzeAdditiveRoutesMount({ baseText: BASE_ROUTES, headText: modified });
    expect(result.additive).toBe(false);
    expect(result.reason).toContain('eliminó o modificó');
    expect(result.line).toContain("'/alpha-items'");

    const removed = analyzeAdditiveRoutesMount({
      baseText: BASE_ROUTES,
      headText: withGamma(BASE_ROUTES).replace("import express from 'express';\n", ''),
    });
    expect(removed.additive).toBe(false);
  });

  it('rejects unrecognized added lines and unsafe arguments', () => {
    const cases: Array<{ name: string; head: string }> = [
      {
        name: 'a middleware added next to the mount',
        head: withGamma(BASE_ROUTES, { mountText: `${GAMMA_MOUNT}  app.use(helmet());\n` }),
      },
      {
        name: 'a call as module argument',
        head: withGamma(BASE_ROUTES, {
          mountText: GAMMA_MOUNT.replace('deps.dbProvider', 'deps.dbProvider()'),
        }),
      },
      {
        name: 'a controller that was not imported',
        head: withGamma(BASE_ROUTES, {
          mountText: GAMMA_MOUNT.replace('new GammaController', 'new OtherController'),
        }),
      },
      {
        name: 'a router factory that was not imported',
        head: withGamma(BASE_ROUTES, {
          mountText: GAMMA_MOUNT.replace('createGammaRouter', 'createOtherRouter'),
        }),
      },
      {
        name: 'an import from outside modules',
        head: withGamma(BASE_ROUTES, {
          importText: "import { createGammaRouter } from './shared/other.js';\n",
        }),
      },
      {
        name: 'a second import of a module already imported',
        head: withGamma(BASE_ROUTES, {
          importText: "import { AlphaExtra } from './modules/alpha/index.js';\n",
          mountText: `  app.use('/alpha-extra', createGammaRouter({}));\n`,
        }),
      },
      {
        name: 'a route that shadows an existing one',
        head: withGamma(BASE_ROUTES, {
          mountText: GAMMA_MOUNT.replace('/gamma-items', '/alpha-items/gamma'),
        }),
      },
      {
        name: 'only the import without a mount',
        head: BASE_ROUTES.replace(
          "} from './modules/alpha/index.js';\n",
          `} from './modules/alpha/index.js';\n${GAMMA_IMPORT}`,
        ),
      },
      {
        name: 'the mount code in a statement that is not app.use',
        head: withGamma(BASE_ROUTES, {
          mountText: GAMMA_MOUNT.replace('app.use(', 'registerRoute('),
        }),
      },
    ];
    for (const { name, head } of cases) {
      const result = analyzeAdditiveRoutesMount({ baseText: BASE_ROUTES, headText: head });
      expect(result.additive, name).toBe(false);
      expect(result.reason, name).toBeTruthy();
    }
  });

  it('rejects a module directory that does not exist and a missing file', () => {
    const missing = analyzeAdditiveRoutesMount({
      baseText: BASE_ROUTES,
      headText: withGamma(BASE_ROUTES),
      moduleExists: () => false,
    });
    expect(missing.additive).toBe(false);
    expect(missing.reason).toContain('gamma');
    expect(analyzeAdditiveRoutesMount({ baseText: null, headText: BASE_ROUTES }).additive).toBe(
      false,
    );
    expect(
      analyzeAdditiveRoutesMount({ baseText: BASE_ROUTES, headText: BASE_ROUTES }).additive,
    ).toBe(false);
  });
});

function virtualHost(files: Record<string, string>) {
  const normalized = new Map(Object.entries(files).map(([k, v]) => [toPosixPath(k), v]));
  return {
    fileExists: (filePath: string) => normalized.has(toPosixPath(filePath)),
    readFile: (filePath: string) => normalized.get(toPosixPath(filePath)),
  };
}

const PROTECTED =
  'apps/backend/src/modules/authorization/infrastructure/http/protected-endpoints.integration.test.ts';
const OPENAPI = 'apps/backend/openapi/openapi.test.ts';
const SMOKE = 'apps/backend/src/app.integration.test.ts';

function buildGraphForRoutes() {
  const files: Record<string, string> = {
    'apps/backend/src/modules/alpha/service.ts': 'export const alpha = 1;',
    'apps/backend/src/modules/alpha/service.test.ts': `import { alpha } from './service'; export const t = alpha;`,
    'apps/backend/src/modules/alpha/alpha.integration.test.ts': `import { app } from '../../app'; export const t = app;`,
    'apps/backend/src/modules/gamma/service.ts': 'export const gamma = 1;',
    'apps/backend/src/modules/gamma/service.test.ts': `import { gamma } from './service'; export const t = gamma;`,
    'apps/backend/src/modules/gamma/gamma.integration.test.ts': `import { gamma } from './service'; export const t = gamma;`,
    [ROUTES]: `import { alpha } from './modules/alpha/service'; export const routes = [alpha];`,
    'apps/backend/src/app.ts': `import { routes } from './routes'; export const app = { routes };`,
    [SMOKE]: `import { app } from './app'; export const t = app;`,
    [PROTECTED]: `export const t = 'routes.ts';`,
    [OPENAPI]: `export const t = 'routes.ts';`,
    'apps/backend/src/server.ts': `import { app } from './app'; export const server = { app };`,
  };
  return buildGraph({ root: '/repo', files: Object.keys(files), host: virtualHost(files) });
}

const specMap = {
  version: 1,
  specs: {
    'login.spec.ts': { features: ['auth'], routes: [], modules: ['auth'], transversal: true },
    'gamma-flow.spec.ts': {
      features: ['gamma'],
      routes: ['_app/gamma/index'],
      modules: ['gamma'],
      transversal: false,
    },
    'alpha-flow.spec.ts': {
      features: ['alpha'],
      routes: [],
      modules: ['alpha'],
      transversal: false,
    },
  },
  sinE2E: {},
};

const rules = {
  ...loadRules(),
  additiveRoutes: {
    file: ROUTES,
    modulesPrefix: 'apps/backend/src/modules/',
    smokeTests: [SMOKE],
    referenceTests: [PROTECTED, OPENAPI],
  },
};

function select(headRoutes: string, changedFiles: string[] = [ROUTES], map: unknown = specMap) {
  return selectAffected({
    changedFiles,
    graph: buildGraphForRoutes(),
    rules,
    contentReader: createVirtualContentReader({
      base: { [ROUTES]: BASE_ROUTES },
      head: { [ROUTES]: headRoutes },
    }),
    specMap: map,
  });
}

describe('routes.ts additive mount selection (HU-094, CA3)', () => {
  it('selects the module tests and the app smoke test for an additive mount', () => {
    const res = select(withGamma(BASE_ROUTES));

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([
      OPENAPI,
      'apps/backend/src/modules/gamma/service.test.ts',
    ]);
    expect(res.selection.backendIntegration).toEqual([
      SMOKE,
      PROTECTED,
      'apps/backend/src/modules/gamma/gamma.integration.test.ts',
    ]);
    expect(res.selection.backendIntegration).not.toContain(
      'apps/backend/src/modules/alpha/alpha.integration.test.ts',
    );
    expect(res.selection.staticFiles).toContain(ROUTES);
    expect(res.selection.e2e.scope).toBe('files');
    expect(res.selection.e2e.files).toEqual([
      'apps/frontend/e2e/gamma-flow.spec.ts',
      'apps/frontend/e2e/login.spec.ts',
    ]);
  });

  it('reports no E2E affected, with the reason, when the map has no spec for the module', () => {
    const withoutGammaSpec = {
      ...specMap,
      specs: { 'login.spec.ts': specMap.specs['login.spec.ts'] },
    };
    const res = select(withGamma(BASE_ROUTES), [ROUTES], withoutGammaSpec);
    expect(res.selection.e2e.scope).toBe('none');
    expect(res.selection.e2e.reason).toContain('Sin E2E afectado');
    expect(res.selection.e2e.reason).toContain('gamma');
  });

  it('keeps the composition root rule for removed, modified or unrecognized lines', () => {
    const modified = withGamma(BASE_ROUTES).replace("'/alpha-items'", "'/alpha-things'");
    for (const head of [
      modified,
      withGamma(BASE_ROUTES, { mountText: `${GAMMA_MOUNT}  app.use(helmet());\n` }),
    ]) {
      const res = select(head);
      expect(res.selection.e2e.scope).toBe('full');
      expect(res.selection.backendIntegration).toContain(
        'apps/backend/src/modules/alpha/alpha.integration.test.ts',
      );
      const why = res.explain.find(
        (item: { target: string; reason: string }) =>
          item.target === ROUTES && item.reason.includes('montaje aditivo'),
      );
      expect(why?.reason).toMatch(/línea|bloque|argumentos|eliminó/);
    }
  });

  it('falls back to the current rule without a content reader or with missing mandatory tests', () => {
    const noReader = selectAffected({
      changedFiles: [ROUTES],
      graph: buildGraphForRoutes(),
      rules,
      specMap,
    });
    expect(noReader.selection.e2e.scope).toBe('full');

    const missingSmoke = selectAffected({
      changedFiles: [ROUTES],
      graph: buildGraphForRoutes(),
      rules: {
        ...rules,
        additiveRoutes: {
          ...rules.additiveRoutes,
          smokeTests: ['apps/backend/src/missing.integration.test.ts'],
        },
      },
      contentReader: createVirtualContentReader({
        base: { [ROUTES]: BASE_ROUTES },
        head: { [ROUTES]: withGamma(BASE_ROUTES) },
      }),
      specMap,
    });
    expect(missingSmoke.selection.e2e.scope).toBe('full');
  });

  it('does not apply the additive rule to another changed file', () => {
    const res = select(withGamma(BASE_ROUTES), ['apps/backend/src/app.ts']);
    expect(res.selection.backendIntegration).toContain(SMOKE);
    expect(res.selection.backendIntegration).not.toContain(
      'apps/backend/src/modules/gamma/gamma.integration.test.ts',
    );
  });
});
