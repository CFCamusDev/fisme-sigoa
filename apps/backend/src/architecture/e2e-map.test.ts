import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  collectRepoInventory,
  normalizeRepoPath,
  validateE2eMap,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/check-e2e-map.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');

describe('check-e2e-map (HU-090, CA5)', () => {
  it('fails when a spec or feature is not mapped', () => {
    const result = validateE2eMap({
      map: {
        version: 1,
        specs: {
          'login.spec.ts': {
            features: ['auth'],
            routes: ['_auth/login'],
            modules: ['auth'],
            transversal: true,
          },
        },
        sinE2E: { features: {}, routes: {}, modules: {} },
      },
      actualSpecs: ['login.spec.ts', 'users.spec.ts'],
      actualFeatures: ['auth', 'users'],
      actualRoutes: ['_auth/login'],
      actualModules: ['auth'],
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('users.spec.ts'),
        expect.stringContaining('users'),
      ]),
    );
  });

  it('rejects orphan entries and empty sinE2E reasons', () => {
    const result = validateE2eMap({
      map: {
        version: 1,
        specs: {
          'ghost.spec.ts': {
            features: ['ghost-feature'],
            routes: ['_app/ghost-route'],
            modules: ['ghost-module'],
            transversal: false,
          },
        },
        sinE2E: {
          features: { annexes: '   ' },
          routes: { '_app/orphan-route': 'motivo' },
          modules: { 'orphan-module': '' },
        },
      },
      actualSpecs: [],
      actualFeatures: ['annexes'],
      actualRoutes: [],
      actualModules: [],
    });

    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('ghost.spec.ts'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('ghost-feature'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('annexes'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('_app/orphan-route'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('orphan-module'))).toBe(true);
  });

  it('normalizes windows separators with path.win32', () => {
    const winRoute = path.win32.join('_app', 'usuarios', 'index');
    expect(normalizeRepoPath(winRoute)).toBe('_app/usuarios/index');

    const result = validateE2eMap({
      map: {
        version: 1,
        specs: {
          'users.spec.ts': {
            features: ['users'],
            routes: [winRoute],
            modules: ['users'],
            transversal: false,
          },
        },
        sinE2E: { features: {}, routes: {}, modules: {} },
      },
      actualSpecs: ['users.spec.ts'],
      actualFeatures: ['users'],
      actualRoutes: ['_app/usuarios/index'],
      actualModules: ['users'],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('validates the repository spec-map.json against actual inventory', () => {
    const inventory = collectRepoInventory(repoRoot);
    const result = validateE2eMap(inventory);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
