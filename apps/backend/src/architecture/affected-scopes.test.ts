import { describe, expect, it } from 'vitest';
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

function buildSampleGraph() {
  const files = {
    'apps/backend/src/modules/users/service.ts': 'export const service = 1;',
    'apps/backend/src/modules/users/service.test.ts': `
      import { service } from './service';
      export const t = service;
    `,
    'apps/frontend/src/features/users/page.tsx': 'export const Page = () => null;',
    'apps/frontend/src/features/users/page.test.tsx': `
      import { Page } from './page';
      export const t = Page;
    `,
    'packages/shared/src/index.ts': 'export const shared = 1;',
    'packages/shared/src/index.test.ts': `
      import { shared } from './index';
      export const t = shared;
    `,
  };
  return buildGraph({
    root: '/repo',
    files: Object.keys(files),
    host: createVirtualHost(files),
  });
}

describe('affected scopes rules (T-086-02, CA3)', () => {
  const rules = loadRules();

  it('runs full static checks and no tests for lint config', () => {
    const graph = buildSampleGraph();
    for (const file of [
      'eslint.config.mjs',
      'commitlint.config.mjs',
      '.prettierrc',
      '.prettierignore',
      'apps/frontend/.prettierignore',
      '.editorconfig',
    ]) {
      expect(classifyFile(file, rules).kind).toBe('static');
      const res = selectAffected({ changedFiles: [file], graph, rules });
      expect(res.mode).toBe('affected');
      expect(res.allReason).toBeNull();
      expect(res.scopes.staticFull).toBe(true);
      expect(res.scopes.deploy).toBe(false);
      expect(res.scopes.frontend).toBe(false);
      expect(res.scopes.tests).toBe(false);
      expect(res.selection.backendUnit).toEqual([]);
      expect(res.selection.backendIntegration).toEqual([]);
      expect(res.selection.frontend).toEqual([]);
      expect(res.selection.shared).toEqual([]);
      expect(res.selection.e2e.scope).toBe('none');
    }
  });

  it('runs image checks without tests build or e2e for deploy files', () => {
    const graph = buildSampleGraph();
    for (const file of [
      'apps/backend/Dockerfile',
      'apps/frontend/Dockerfile',
      '.dockerignore',
      'apps/frontend/nginx.conf',
      'apps/frontend/security-headers.conf',
      'docker-compose.yml',
      'docker-compose.prod.yml',
      'deploy/seccomp/chromium.json',
    ]) {
      expect(classifyFile(file, rules).kind).toBe('deploy');
      const res = selectAffected({ changedFiles: [file], graph, rules });
      expect(res.mode).toBe('affected');
      expect(res.allReason).toBeNull();
      expect(res.scopes.deploy).toBe(true);
      expect(res.scopes.staticFull).toBe(false);
      expect(res.scopes.frontend).toBe(false);
      expect(res.scopes.tests).toBe(false);
      expect(res.selection.backendUnit).toEqual([]);
      expect(res.selection.frontend).toEqual([]);
      expect(res.selection.e2e.scope).toBe('none');
    }
  });

  it('runs build and e2e and the matching frontend tests for frontend files', () => {
    const graph = buildSampleGraph();
    for (const file of [
      'apps/frontend/vite.config.ts',
      'apps/frontend/index.html',
      'apps/frontend/components.json',
      'apps/frontend/scripts/check-design-tokens.mjs',
    ]) {
      expect(classifyFile(file, rules).kind).toBe('frontend');
      const res = selectAffected({ changedFiles: [file], graph, rules });
      expect(res.mode).toBe('affected');
      expect(res.allReason).toBeNull();
      expect(res.scopes.frontend).toBe(true);
      expect(res.scopes.tests).toBe(true);
      expect(res.selection.backendUnit).toEqual([]);
      expect(res.selection.backendIntegration).toEqual([]);
      expect(res.selection.shared).toEqual([]);
      expect(res.selection.e2e.scope).toBe('full');
    }
  });

  it('keeps everything for a scope combined with a global trigger', () => {
    const graph = buildSampleGraph();
    const res = selectAffected({
      changedFiles: ['eslint.config.mjs', 'pnpm-lock.yaml'],
      graph,
      rules,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason).toEqual({
      code: 'global-trigger',
      file: 'pnpm-lock.yaml',
      detail: expect.stringContaining('pnpm-lock.yaml'),
    });
  });

  it('reports allReason and scopes', () => {
    const graph = buildSampleGraph();

    const unknownRes = selectAffected({ changedFiles: ['unknown.xyz'], graph, rules });
    expect(unknownRes.mode).toBe('all');
    expect(unknownRes.allReason).toEqual({
      code: 'unknown-file',
      file: 'unknown.xyz',
      detail: expect.stringContaining('unknown.xyz'),
    });
    expect(unknownRes.scopes.tests).toBe(true);

    const noDiffRes = selectAffected({ changedFiles: null, graph, rules });
    expect(noDiffRes.mode).toBe('all');
    expect(noDiffRes.allReason?.code).toBe('no-diff');
    expect(noDiffRes.allReason?.file).toBeNull();

    const affectedRes = selectAffected({
      changedFiles: ['apps/backend/src/modules/users/service.ts'],
      graph,
      rules,
    });
    expect(affectedRes.mode).toBe('affected');
    expect(affectedRes.allReason).toBeNull();
    expect(affectedRes.scopes).toEqual({
      tests: true,
      staticFull: false,
      deploy: false,
      frontend: false,
      workflows: false,
      prismaTypes: false,
    });
  });

  it('runs static checks and workflow referencing tests for workflow changes (T-086-09, CA7)', () => {
    const files = {
      'apps/backend/src/architecture/pr-checks-workflow.test.ts': `
        import path from 'node:path';
        export const wf = path.posix.join(repoRoot, '.github', 'workflows', 'pr-checks.yml');
      `,
      'apps/backend/src/modules/users/users.test.ts': 'export const ok = true;',
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    expect(classifyFile('.github/workflows/pr-checks.yml', rules)).toEqual({
      kind: 'workflows',
      scope: 'workflows',
    });

    const res = selectAffected({
      changedFiles: ['.github/workflows/pr-checks.yml'],
      graph,
      rules,
    });

    expect(res.mode).toBe('affected');
    expect(res.allReason).toBeNull();
    expect(res.scopes.workflows).toBe(true);
    expect(res.scopes.staticFull).toBe(true);
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/architecture/pr-checks-workflow.test.ts',
    ]);
    expect(res.selection.e2e.scope).toBe('none');
  });

  it('runs everything when a workflow changes with a global trigger (T-086-09)', () => {
    const graph = buildSampleGraph();
    const res = selectAffected({
      changedFiles: ['.github/workflows/pr-checks.yml', 'tsconfig.base.json'],
      graph,
      rules,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason).toEqual({
      code: 'global-trigger',
      file: 'tsconfig.base.json',
      detail: expect.stringContaining('tsconfig.base.json'),
    });
  });
});
