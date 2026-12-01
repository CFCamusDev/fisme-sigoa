import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const VITEST_CONFIG_PATH = resolve(REPO_ROOT, 'apps/backend/vitest.config.ts');

describe('vitest integration project config (T-088-05)', () => {
  const configText = readFileSync(VITEST_CONFIG_PATH, 'utf8');

  it('runs integration without module reload', () => {
    const integrationIdx = configText.indexOf("name: 'integration'");
    expect(integrationIdx).toBeGreaterThan(-1);
    const integrationBlock = configText.slice(integrationIdx);

    expect(integrationBlock).toContain("pool: 'forks'");
    expect(integrationBlock).toContain('isolate: false');
    expect(integrationBlock).toContain('unstubEnvs: true');
    expect(integrationBlock).toContain('restoreMocks: true');
  });

  it('keeps one database per worker', () => {
    expect(configText).toContain('resolveWorkerCount()');
    expect(configText).toContain('fileParallelism: integrationWorkers > 1');
    expect(configText).toContain('maxWorkers: integrationWorkers');
    expect(configText).toContain("globalSetup: ['src/test/db/global-setup.ts']");
  });
});
