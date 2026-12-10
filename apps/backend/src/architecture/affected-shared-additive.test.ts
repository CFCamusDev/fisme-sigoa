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
  selectAffected,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/select.mjs';
import {
  refineSharedEdges,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/symbols.mjs';

const BARREL = 'packages/shared/src/index.ts';
const NEW_FILE = 'packages/shared/src/gamma.ts';
const NEW_TEST = 'packages/shared/src/gamma.test.ts';
const BASE_BARREL = `export * from './alpha.js';\n`;
const HEAD_BARREL = `${BASE_BARREL}export * from './gamma.js';\n`;

const files: Record<string, string> = {
  [BARREL]: HEAD_BARREL,
  'packages/shared/src/alpha.ts': 'export const AlphaSchema = 1;',
  'packages/shared/src/alpha.test.ts': `import { AlphaSchema } from './alpha'; export const t = AlphaSchema;`,
  [NEW_FILE]: 'export const GammaSchema = 2;',
  [NEW_TEST]: `import { GammaSchema } from './gamma'; export const t = GammaSchema;`,
  'apps/frontend/src/features/gamma/api.ts': `import { GammaSchema } from '@sigoa/shared'; export const g = GammaSchema;`,
  'apps/frontend/src/features/gamma/api.test.ts': `import { g } from './api'; export const t = g;`,
  'apps/frontend/src/features/alpha/api.ts': `import { AlphaSchema } from '@sigoa/shared'; export const a = AlphaSchema;`,
  'apps/frontend/src/features/alpha/api.test.ts': `import { a } from './api'; export const t = a;`,
  'apps/backend/src/modules/alpha/alpha.test.ts': `import { AlphaSchema } from '@sigoa/shared'; export const t = AlphaSchema;`,
};

function buildSharedGraph() {
  const normalized = new Map(Object.entries(files).map(([k, v]) => [toPosixPath(k), v]));
  const graph = buildGraph({
    root: '/repo',
    files: Object.keys(files),
    host: {
      fileExists: (filePath: string) => normalized.has(toPosixPath(filePath)),
      readFile: (filePath: string) => normalized.get(toPosixPath(filePath)),
    },
  });
  refineSharedEdges(graph);
  return graph;
}

const specMap = {
  version: 1,
  specs: {
    'login.spec.ts': { features: ['auth'], routes: [], modules: ['auth'], transversal: true },
    'gamma-flow.spec.ts': {
      features: ['gamma'],
      routes: [],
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

function select(
  changedFiles: string[],
  base: Record<string, string>,
  head: Record<string, string>,
  map: unknown = specMap,
) {
  return selectAffected({
    changedFiles,
    graph: buildSharedGraph(),
    rules: loadRules(),
    contentReader: createVirtualContentReader({ base, head }),
    specMap: map,
  });
}

const additiveBase = { [BARREL]: BASE_BARREL };
const additiveHead = {
  [BARREL]: HEAD_BARREL,
  [NEW_FILE]: files[NEW_FILE] as string,
  [NEW_TEST]: files[NEW_TEST] as string,
};
const additiveChanged = [BARREL, NEW_FILE, NEW_TEST];

describe('packages/shared additive selection (HU-094, CA5)', () => {
  it('selects only the importers of the new barrel symbols', () => {
    const res = select(additiveChanged, additiveBase, additiveHead);

    expect(res.mode).toBe('affected');
    expect(res.selection.shared).toContain(NEW_TEST);
    expect(res.selection.frontend).toEqual(['apps/frontend/src/features/gamma/api.test.ts']);
    expect(res.selection.backendUnit).not.toContain('apps/backend/src/modules/alpha/alpha.test.ts');
  });

  it('selects E2E specs of the importing features through the map', () => {
    const res = select(additiveChanged, additiveBase, additiveHead);
    expect(res.selection.e2e.scope).toBe('files');
    expect(res.selection.e2e.files).toEqual([
      'apps/frontend/e2e/gamma-flow.spec.ts',
      'apps/frontend/e2e/login.spec.ts',
    ]);

    const withoutSpec = select(additiveChanged, additiveBase, additiveHead, {
      ...specMap,
      specs: { 'login.spec.ts': specMap.specs['login.spec.ts'] },
    });
    expect(withoutSpec.selection.e2e.scope).toBe('full');
  });

  it('keeps the current rule when an existing shared file is modified or deleted', () => {
    const cases: Array<{
      name: string;
      changed: string[];
      base: Record<string, string>;
      head: Record<string, string>;
    }> = [
      {
        name: 'modified existing file',
        changed: [...additiveChanged, 'packages/shared/src/alpha.ts'],
        base: { ...additiveBase, 'packages/shared/src/alpha.ts': 'export const AlphaSchema = 0;' },
        head: additiveHead,
      },
      {
        name: 'deleted file',
        changed: [...additiveChanged, 'packages/shared/src/old.ts'],
        base: { ...additiveBase, 'packages/shared/src/old.ts': 'export const Old = 1;' },
        head: additiveHead,
      },
      {
        name: 'barrel line removed',
        changed: additiveChanged,
        base: { [BARREL]: `${BASE_BARREL}export * from './zeta.js';\n` },
        head: additiveHead,
      },
      {
        name: 'barrel exports a file that is not new',
        changed: additiveChanged,
        base: additiveBase,
        head: {
          ...additiveHead,
          [BARREL]: `${HEAD_BARREL}export * from './alpha.js';\nexport * from './beta.js';\n`,
        },
      },
      {
        name: 'barrel line that is not an export',
        changed: additiveChanged,
        base: additiveBase,
        head: { ...additiveHead, [BARREL]: `${HEAD_BARREL}console.log('x');\n` },
      },
    ];
    for (const { name, changed, base, head } of cases) {
      const res = select(changed, base, head);
      expect(res.selection.e2e.scope, name).toBe('full');
      expect(
        res.explain.some((item: { reason: string }) =>
          item.reason.includes('cambio aditivo de packages/shared'),
        ),
        name,
      ).toBe(true);
    }

    const noReader = selectAffected({
      changedFiles: additiveChanged,
      graph: buildSharedGraph(),
      rules: loadRules(),
      specMap,
    });
    expect(noReader.selection.e2e.scope).toBe('full');
  });
});
