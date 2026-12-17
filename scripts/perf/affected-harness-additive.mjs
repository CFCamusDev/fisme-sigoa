import { createVirtualContentReader } from '../ci/affected/content-reader.mjs';
import { buildGraph, toPosixPath } from '../ci/affected/graph.mjs';
import { loadRules } from '../ci/affected/rules.mjs';
import { selectAffected } from '../ci/affected/select.mjs';
import { refineSharedEdges } from '../ci/affected/symbols.mjs';

/**
 * Casos de inyección de fallos sobre repositorios sintéticos para las reglas aditivas de la HU-094
 * (montaje en `routes.ts`, migración con relación inversa, `packages/shared` aditivo). Cada caso declara
 * qué pruebas dependen por construcción del archivo con el fallo (`mustSelect`); una omisión es una
 * prueba de esa lista que la selección no incluye. Nunca usa código real de otras HU.
 */

const ROUTES = 'apps/backend/src/routes.ts';
const SMOKE = 'apps/backend/src/app.integration.test.ts';
const PROTECTED =
  'apps/backend/src/modules/authorization/infrastructure/http/protected-endpoints.integration.test.ts';
const OPENAPI = 'apps/backend/openapi/openapi.test.ts';
const RESET_UNIT = 'apps/backend/src/database-reset/reset-tables.test.ts';
const RESET_INTEGRATION = 'apps/backend/src/database-reset/run-database-reset.integration.test.ts';
const SCHEMA = 'apps/backend/prisma/schema.prisma';
const MIGRATION = 'apps/backend/prisma/migrations/20261209000000_add_action/migration.sql';
const BARREL = 'packages/shared/src/index.ts';

const BASE_ROUTES = `import {
  AlphaController,
  createAlphaModule,
  createAlphaRouter,
} from './modules/alpha/index.js';

export function setupAppRoutes(app: Express, deps: Deps): void {
  const alphaModule = createAlphaModule({ dbProvider: deps.dbProvider });
  app.use(
    '/alpha-items',
    createAlphaRouter({
      controller: new AlphaController({ listUseCase: alphaModule.list }),
      authenticate: authServices.authenticate,
    }),
  );
}
`;

const GAMMA_ROUTES = BASE_ROUTES.replace(
  "} from './modules/alpha/index.js';\n",
  `} from './modules/alpha/index.js';
import {
  GammaController,
  createGammaModule,
  createGammaRouter,
} from './modules/gamma/index.js';
`,
).replace(
  '  );\n}\n',
  `  );
  const gammaModule = createGammaModule({ dbProvider: deps.dbProvider });
  app.use(
    '/gamma-items',
    createGammaRouter({
      controller: new GammaController({ registerUseCase: gammaModule.register }),
      authenticate: authServices.authenticate,
    }),
  );
}
`,
);

const SCHEMA_BASE = `model Program {
  id   String @id
  code String
  @@map("programs")
}
`;
const SCHEMA_HEAD = `model Program {
  id   String @id
  code String
  actions ImprovementAction[]
  @@map("programs")
}

model ImprovementAction {
  id        String  @id
  programId String
  program   Program @relation(fields: [programId], references: [id])
  @@map("improvement_actions")
}
`;
const MIGRATION_SQL = `CREATE TABLE "improvement_actions" ("id" TEXT NOT NULL, "programId" TEXT NOT NULL, CONSTRAINT "improvement_actions_pkey" PRIMARY KEY ("id"));
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
`;

const REPO_FILES = {
  [ROUTES]: GAMMA_ROUTES,
  'apps/backend/src/app.ts': `import { setupAppRoutes } from './routes'; export const app = { setupAppRoutes };`,
  [SMOKE]: `import { app } from './app'; export const t = app;`,
  [PROTECTED]: `export const t = 'routes.ts';`,
  [OPENAPI]: `export const t = 'routes.ts';`,
  [RESET_UNIT]: `export const tables = ['programs'];`,
  [RESET_INTEGRATION]: `export const sql = 'TRUNCATE';`,
  'apps/backend/src/modules/alpha/index.ts': `export * from './service';`,
  'apps/backend/src/modules/alpha/service.ts': `export const alpha = 1;`,
  'apps/backend/src/modules/alpha/service.test.ts': `import { alpha } from './service'; export const t = alpha;`,
  'apps/backend/src/modules/alpha/alpha.integration.test.ts': `import { app } from '../../app'; export const t = app;`,
  'apps/backend/src/modules/gamma/index.ts': `export * from './service';`,
  'apps/backend/src/modules/gamma/service.ts': `export const gamma = 1;`,
  'apps/backend/src/modules/gamma/service.test.ts': `import { gamma } from './service'; export const t = gamma;`,
  'apps/backend/src/modules/gamma/gamma.integration.test.ts': `import { gamma } from './service'; export const t = gamma;`,
  'apps/backend/src/modules/programs/program.repository.ts': `export const p = (prisma: any) => prisma.program.findMany();`,
  'apps/backend/src/modules/programs/program.repository.test.ts': `import { p } from './program.repository'; export const t = p;`,
  'apps/backend/src/modules/actions/action.repository.ts': `export const a = (prisma: any) => prisma.improvementAction.findMany();`,
  'apps/backend/src/modules/actions/action.repository.test.ts': `import { a } from './action.repository'; export const t = a;`,
  [BARREL]: `export * from './alpha.js';\nexport * from './gamma.js';\n`,
  'packages/shared/src/alpha.ts': 'export const AlphaSchema = 1;',
  'packages/shared/src/gamma.ts': 'export const GammaSchema = 2;',
  'packages/shared/src/gamma.test.ts': `import { GammaSchema } from './gamma'; export const t = GammaSchema;`,
  'apps/frontend/src/features/gamma/api.ts': `import { GammaSchema } from '@sigoa/shared'; export const g = GammaSchema;`,
  'apps/frontend/src/features/gamma/api.test.ts': `import { g } from './api'; export const t = g;`,
  'apps/frontend/src/features/alpha/api.ts': `import { AlphaSchema } from '@sigoa/shared'; export const a = AlphaSchema;`,
  'apps/frontend/src/features/alpha/api.test.ts': `import { a } from './api'; export const t = a;`,
};

function buildSyntheticGraph() {
  const normalized = new Map(Object.entries(REPO_FILES).map(([k, v]) => [toPosixPath(k), v]));
  const graph = buildGraph({
    root: '/repo',
    files: Object.keys(REPO_FILES),
    host: {
      fileExists: (filePath) => normalized.has(toPosixPath(filePath)),
      readFile: (filePath) => normalized.get(toPosixPath(filePath)),
    },
  });
  refineSharedEdges(graph);
  return graph;
}

function buildSpecMap(gammaModules = ['gamma']) {
  return {
    version: 1,
    specs: {
      'login.spec.ts': { features: ['auth'], routes: [], modules: ['auth'], transversal: true },
      'gamma-flow.spec.ts': {
        features: ['gamma'],
        routes: [],
        modules: gammaModules,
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
}

function buildRules() {
  const rules = loadRules();
  return {
    ...rules,
    additiveRoutes: {
      file: ROUTES,
      modulesPrefix: 'apps/backend/src/modules/',
      smokeTests: [SMOKE],
      referenceTests: [PROTECTED, OPENAPI],
    },
    prisma: { ...rules.prisma, newTableTests: [RESET_UNIT, RESET_INTEGRATION] },
  };
}

function flatten(selection) {
  return new Set([
    ...selection.backendUnit,
    ...selection.backendIntegration,
    ...selection.frontend,
    ...selection.shared,
  ]);
}

function evaluateCase({
  id,
  description,
  faultFile,
  changedFiles,
  base,
  head,
  mustSelect,
  mustSelectSpecs = [],
  specMap,
  expectOmissions = false,
}) {
  const result = selectAffected({
    changedFiles,
    graph: buildSyntheticGraph(),
    rules: buildRules(),
    contentReader: createVirtualContentReader({ base, head }),
    specMap: specMap ?? buildSpecMap(),
  });
  const selected = flatten(result.selection);
  const e2e = result.selection.e2e;
  const selectedSpecs = new Set((e2e.files ?? []).map((file) => file.split('/').pop()));
  const omittedTests = mustSelect.filter((file) => !selected.has(file));
  const omittedSpecs =
    e2e.scope === 'full' ? [] : mustSelectSpecs.filter((spec) => !selectedSpecs.has(spec));
  const omissions = omittedTests.length + omittedSpecs.length;
  return {
    id,
    description,
    faultFile,
    selectionMode: result.mode,
    e2eScope: e2e.scope,
    selectedCount: selected.size,
    mustSelect,
    omittedTests,
    omittedSpecs,
    omissions,
    expectOmissions,
    ok: expectOmissions ? omissions > 0 : omissions === 0,
  };
}

/**
 * Ejecuta los casos (a)–(d) con fallo inyectado y el caso adicional del spec mal asociado.
 * @returns {{ mode: 'additive', cases: object[], omissions: number, ok: boolean }}
 */
export function runAdditiveCases() {
  const routesBase = { [ROUTES]: BASE_ROUTES };
  const routesHead = { [ROUTES]: GAMMA_ROUTES };
  const cases = [
    evaluateCase({
      id: 'a-existing-module-with-additive-mount',
      description:
        'Módulo existente (alpha) junto a un montaje aditivo (gamma); fallo en el módulo nuevo',
      faultFile: 'apps/backend/src/modules/gamma/service.ts',
      changedFiles: [ROUTES, 'apps/backend/src/modules/gamma/service.ts'],
      base: routesBase,
      head: routesHead,
      mustSelect: [
        'apps/backend/src/modules/gamma/service.test.ts',
        'apps/backend/src/modules/gamma/gamma.integration.test.ts',
        SMOKE,
      ],
      mustSelectSpecs: ['gamma-flow.spec.ts'],
    }),
    evaluateCase({
      id: 'b-prisma-parent-of-new-foreign-key',
      description: 'Modelo padre de una FK nueva; fallo en el repositorio de la tabla nueva',
      faultFile: 'apps/backend/src/modules/actions/action.repository.ts',
      changedFiles: [SCHEMA, MIGRATION, 'apps/backend/src/modules/actions/action.repository.ts'],
      base: { [SCHEMA]: SCHEMA_BASE },
      head: { [SCHEMA]: SCHEMA_HEAD, [MIGRATION]: MIGRATION_SQL },
      mustSelect: [
        'apps/backend/src/modules/actions/action.repository.test.ts',
        RESET_UNIT,
        RESET_INTEGRATION,
      ],
    }),
    evaluateCase({
      id: 'c-shared-new-schema-next-to-existing',
      description:
        'Esquema nuevo de packages/shared junto a uno existente; fallo en el esquema nuevo',
      faultFile: 'packages/shared/src/gamma.ts',
      changedFiles: [BARREL, 'packages/shared/src/gamma.ts', 'packages/shared/src/gamma.test.ts'],
      base: { [BARREL]: `export * from './alpha.js';\n` },
      head: {
        [BARREL]: REPO_FILES[BARREL],
        'packages/shared/src/gamma.ts': REPO_FILES['packages/shared/src/gamma.ts'],
        'packages/shared/src/gamma.test.ts': REPO_FILES['packages/shared/src/gamma.test.ts'],
      },
      mustSelect: [
        'packages/shared/src/gamma.test.ts',
        'apps/frontend/src/features/gamma/api.test.ts',
      ],
      mustSelectSpecs: ['gamma-flow.spec.ts'],
    }),
    evaluateCase({
      id: 'd-non-additive-line-in-routes',
      description:
        'Línea no aditiva en routes.ts (ruta existente modificada); fallo en el módulo existente',
      faultFile: 'apps/backend/src/modules/alpha/service.ts',
      changedFiles: [ROUTES],
      base: routesBase,
      head: { [ROUTES]: GAMMA_ROUTES.replace("'/alpha-items'", "'/alpha-things'") },
      mustSelect: ['apps/backend/src/modules/alpha/alpha.integration.test.ts', SMOKE],
      mustSelectSpecs: ['alpha-flow.spec.ts'],
    }),
    evaluateCase({
      id: 'e-spec-wrongly-mapped-to-module',
      description: 'El spec que ejercita el módulo no lo lista en modules: debe verse como omisión',
      faultFile: 'apps/backend/src/modules/gamma/service.ts',
      changedFiles: [ROUTES, 'apps/backend/src/modules/gamma/service.ts'],
      base: routesBase,
      head: routesHead,
      mustSelect: ['apps/backend/src/modules/gamma/service.test.ts'],
      mustSelectSpecs: ['gamma-flow.spec.ts'],
      specMap: {
        ...buildSpecMap(['other']),
        specs: {
          ...buildSpecMap(['other']).specs,
          'gamma-flow.spec.ts': {
            features: ['unmapped'],
            routes: [],
            modules: ['other'],
            transversal: false,
          },
        },
      },
      expectOmissions: true,
    }),
  ];
  const omissions = cases
    .filter((c) => !c.expectOmissions)
    .reduce((sum, c) => sum + c.omissions, 0);
  return { mode: 'additive', cases, omissions, ok: cases.every((c) => c.ok) };
}
