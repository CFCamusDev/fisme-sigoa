import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  classifyFile,
  loadRules,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/rules.mjs';
import {
  collectTrackedFiles,
  findUnclassifiedFiles,
  runCoverageCheck,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/check-rules-coverage.mjs';

describe('affected rules coverage check (T-086-01, CA1)', () => {
  const rules = loadRules();

  it('reports every file without a rule with its name', () => {
    const unclassified = findUnclassifiedFiles(
      ['README.md', 'custom/unclassified.cfg', 'another-unknown.toml'],
      rules,
    );

    expect(unclassified.map((item: { file: string }) => item.file)).toEqual([
      'another-unknown.toml',
      'custom/unclassified.cfg',
    ]);
    for (const item of unclassified) {
      expect(item.suggestion).toContain('rules.json');
    }
  });

  it('exits with an error when a file is unclassified', () => {
    const result = runCoverageCheck({
      files: ['README.md', 'unclassified.custom'],
      rules,
    });

    expect(result.ok).toBe(false);
    expect(result.totalFiles).toBe(2);
    expect(result.unclassified).toHaveLength(1);
    expect(result.unclassified[0]?.file).toBe('unclassified.custom');
    expect(result.unclassified[0]?.suggestion).toBeTruthy();
  });

  it('accepts inert, global, code, test and graph files', () => {
    const files = [
      'docs/historias.md',
      'pnpm-lock.yaml',
      'apps/backend/src/routes.ts',
      'apps/backend/src/modules/users/user.test.ts',
      'scripts/ci/affected/select.mjs',
    ];

    const result = runCoverageCheck({ files, rules });
    expect(result.ok).toBe(true);
    expect(result.unclassified).toEqual([]);

    expect(classifyFile('docs/historias.md', rules).kind).toBe('inert');
    expect(classifyFile('pnpm-lock.yaml', rules).kind).toBe('global');
    expect(classifyFile('apps/backend/src/routes.ts', rules).kind).toBe('code');
    expect(classifyFile('apps/backend/src/modules/users/user.test.ts', rules).kind).toBe('test');
    expect(classifyFile('scripts/ci/affected/select.mjs', rules).kind).toBe('code');
  });

  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
  let cachedTrackedFiles: string[] | null = null;
  const getTrackedFiles = (): string[] => {
    if (cachedTrackedFiles !== null) {
      return cachedTrackedFiles;
    }
    const files: string[] = collectTrackedFiles({ root: repoRoot });
    cachedTrackedFiles = files;
    return files;
  };

  it('classifies every tracked file', () => {
    const result = runCoverageCheck({ files: getTrackedFiles(), rules });

    expect(result.totalFiles).toBeGreaterThan(0);
    expect(result.unclassified).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('fails naming the file and the missing rule for an unknown type', () => {
    const tracked = getTrackedFiles();
    const result = runCoverageCheck({
      files: [...tracked, 'custom-unclassified/unknown-file.toml'],
      rules,
    });

    expect(result.ok).toBe(false);
    expect(result.unclassified).toHaveLength(1);
    expect(result.unclassified[0]?.file).toBe('custom-unclassified/unknown-file.toml');
    expect(result.unclassified[0]?.suggestion).toContain('rules.json');
  });
});
