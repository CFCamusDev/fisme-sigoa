import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCacheFlags,
  buildToolCommand,
  parseCacheArgs,
  shouldUseCache,
  // @ts-expect-error script sin archivo de declaraciones .d.ts
} from '../../../../scripts/ci/cache-flags.mjs';

describe('cache-flags wrapper (T-088-06)', () => {
  it('adds cache flags only outside the CI', () => {
    expect(shouldUseCache({})).toBe(true);
    expect(shouldUseCache({ CI: 'true' })).toBe(false);

    const localEslint = buildCacheFlags('eslint', 'backend', {
      repoRoot: '/repo',
      env: {},
      pathImpl: path.posix,
    });
    expect(localEslint).toEqual([
      '--cache',
      '--cache-location',
      '/repo/node_modules/.cache/eslint/backend/',
      '--cache-strategy',
      'content',
    ]);

    const ciEslint = buildCacheFlags('eslint', 'backend', {
      repoRoot: '/repo',
      env: { CI: 'true' },
      pathImpl: path.posix,
    });
    expect(ciEslint).toEqual([]);
  });

  it('never caches when SIGOA_NO_CACHE is set', () => {
    expect(shouldUseCache({ SIGOA_NO_CACHE: '1' })).toBe(false);
    expect(
      buildCacheFlags('tsc', 'frontend', {
        repoRoot: '/repo',
        env: { SIGOA_NO_CACHE: '1' },
        pathImpl: path.posix,
      }),
    ).toEqual([]);
    expect(
      buildCacheFlags('prettier', 'shared', {
        repoRoot: '/repo',
        env: { SIGOA_NO_CACHE: 'true' },
        pathImpl: path.posix,
      }),
    ).toEqual([]);
  });

  it('keeps one cache location per package', () => {
    const winRoot = 'C:\\repo';
    const backendTsc = buildToolCommand(['tsc', 'backend', '--', '--noEmit'], {
      repoRoot: winRoot,
      env: {},
      pathImpl: path.win32,
    });
    const frontendTsc = buildToolCommand(['tsc', 'frontend', '--', '--noEmit'], {
      repoRoot: winRoot,
      env: {},
      pathImpl: path.win32,
    });

    expect(backendTsc.args).toContain('C:\\repo\\node_modules\\.cache\\tsc\\backend.tsbuildinfo');
    expect(frontendTsc.args).toContain('C:\\repo\\node_modules\\.cache\\tsc\\frontend.tsbuildinfo');

    const prettierFlags = buildCacheFlags('prettier', 'backend', {
      repoRoot: '/repo',
      env: {},
      pathImpl: path.posix,
    });
    expect(prettierFlags).toContain('/repo/node_modules/.cache/prettier/backend');

    expect(() => parseCacheArgs(['unknown', 'backend'])).toThrow(/Herramienta inválida/);
    expect(() => parseCacheArgs(['eslint', '../bad'])).toThrow(/paquete inválido/);
  });
});
