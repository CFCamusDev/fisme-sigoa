import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const BACKEND_SRC = resolve(REPO_ROOT, 'apps/backend/src');
const VITEST_CONFIG_PATH = resolve(REPO_ROOT, 'apps/backend/vitest.config.ts');

function walkIntegrationTests(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkIntegrationTests(fullPath));
    } else if (entry.name.endsWith('.integration.test.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('integration shared state guard (T-088-05)', () => {
  it('restores stubbed environment and mocks in every integration file', () => {
    const vitestConfig = readFileSync(VITEST_CONFIG_PATH, 'utf8');
    const integrationBlock = vitestConfig.slice(vitestConfig.indexOf("name: 'integration'"));

    expect(integrationBlock).toContain('unstubEnvs: true');
    expect(integrationBlock).toContain('restoreMocks: true');

    const files = walkIntegrationTests(BACKEND_SRC);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const hasFakeTimers = /vi\.useFakeTimers\s*\(/.test(content);
      const hasStubGlobal = /vi\.stubGlobal\s*\(/.test(content);
      const hasDirectEnvAssign = /process\.env\.[A-Z0-9_]+\s*=/.test(content);

      if (hasFakeTimers && !/vi\.useRealTimers\s*\(/.test(content)) {
        violations.push(`${file}: usa vi.useFakeTimers sin vi.useRealTimers`);
      }
      if (hasStubGlobal && !/vi\.unstubAllGlobals\s*\(/.test(content)) {
        violations.push(`${file}: usa vi.stubGlobal sin vi.unstubAllGlobals`);
      }
      if (hasDirectEnvAssign && !/(afterEach|afterAll)\s*\(/.test(content)) {
        violations.push(`${file}: asigna process.env.* directamente sin afterEach/afterAll`);
      }
    }

    expect(violations).toEqual([]);
  });
});
