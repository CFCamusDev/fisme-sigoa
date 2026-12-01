import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACKAGES,
  buildAffectedCommands,
  buildCommandsFromSelection,
  classifyChangedFiles,
  parseArgs,
  // @ts-expect-error script sin archivo de declaraciones .d.ts
} from '../../../../scripts/perf/test-affected.mjs';

describe('test-affected script (T-078-18, T-085-07)', () => {
  it('parses --base, --dry-run, --explain and --all and rejects unknown arguments', () => {
    expect(parseArgs([])).toEqual({ base: 'develop', dryRun: false, explain: false, all: false });
    expect(parseArgs(['--base', 'origin/develop', '--dry-run', '--explain', '--all'])).toEqual({
      base: 'origin/develop',
      dryRun: true,
      explain: true,
      all: true,
    });
    expect(() => parseArgs(['--base'])).toThrow(/--base requiere/);
    expect(() => parseArgs(['--base', '--dry-run'])).toThrow(/--base requiere/);
    expect(() => parseArgs(['--wat'])).toThrow(/desconocido/);
  });

  it('splits the changed files by package with paths relative to the package', () => {
    const groups = classifyChangedFiles([
      'apps/backend/src/modules/users/application/create-user.ts',
      'apps/frontend/src/features/users/users-page.tsx',
      'packages/shared/src/schemas/user.ts',
    ]);
    expect(groups).toEqual({
      backend: ['src/modules/users/application/create-user.ts'],
      frontend: ['src/features/users/users-page.tsx'],
      shared: ['src/schemas/user.ts'],
    });
  });

  it('ignores what is not code, e2e specs, generated output and other folders', () => {
    const groups = classifyChangedFiles([
      'README.md',
      'package.json',
      'pnpm-lock.yaml',
      'docs/historias.md',
      'apps/backend/prisma/schema.prisma',
      'apps/backend/dist/server.js',
      'apps/backend/coverage/lcov.info',
      'apps/frontend/e2e/users.spec.ts',
      'apps/frontend/test-results/a.js',
      'packages/shared/dist/index.js',
      'scripts/ci/verify-pr-local.mjs',
    ]);
    expect(groups).toEqual({ backend: [], frontend: [], shared: [] });
  });

  it('normalizes windows separators, deduplicates and keeps paths with spaces', () => {
    const groups = classifyChangedFiles([
      'apps\\backend\\src\\a b\\case.ts',
      'apps/backend/src/a b/case.ts',
      '  apps/frontend/src/x.tsx  ',
      '',
    ]);
    expect(groups.backend).toEqual(['src/a b/case.ts']);
    expect(groups.frontend).toEqual(['src/x.tsx']);
  });

  it('builds one vitest related command per package that has changes', () => {
    const commands = buildAffectedCommands(
      classifyChangedFiles([
        'apps/backend/src/a.ts',
        'apps/backend/src/b c.ts',
        'packages/shared/src/s.ts',
      ]),
    );

    expect(commands.map((command: { id: string }) => command.id)).toEqual(['backend', 'shared']);
    const backend = commands[0].command as string;
    expect(backend).toContain('pnpm --filter backend exec vitest related');
    expect(backend).toContain('"src/a.ts" "src/b c.ts"');
    expect(backend).toContain('--run --passWithNoTests --project unit');
    expect(commands[1].command).toContain(
      'pnpm --filter @sigoa/shared exec vitest related "src/s.ts"',
    );
    expect(commands[1].command).not.toContain('--project');
  });

  it('builds unit and integration commands from engine selection and supports --all', () => {
    const commands = buildCommandsFromSelection({
      mode: 'affected',
      selection: {
        backendUnit: ['apps/backend/src/modules/users/user.test.ts'],
        backendIntegration: ['apps/backend/src/modules/users/users.integration.test.ts'],
        frontend: ['apps/frontend/src/features/users/users-page.test.tsx'],
        shared: ['packages/shared/src/schemas/user.test.ts'],
      },
    });

    expect(commands.map((c: { id: string }) => c.id)).toEqual([
      'backend-unit',
      'backend-integration',
      'frontend',
      'shared',
    ]);
    expect(commands[0].command).toBe(
      'pnpm --filter backend exec vitest run --project unit "src/modules/users/user.test.ts"',
    );
    expect(commands[1].command).toBe(
      'pnpm --filter backend exec vitest run --project integration "src/modules/users/users.integration.test.ts"',
    );
    expect(commands[1].requiresPostgres).toBe(true);
    expect(commands[2].command).toBe(
      'pnpm --filter frontend exec vitest run "src/features/users/users-page.test.tsx"',
    );
    expect(commands[3].command).toBe(
      'pnpm --filter @sigoa/shared exec vitest run "src/schemas/user.test.ts"',
    );

    const allCommands = buildCommandsFromSelection(
      {
        mode: 'affected',
        selection: { backendUnit: [], backendIntegration: [], frontend: [], shared: [] },
      },
      { all: true },
    );
    expect(allCommands.map((c: { id: string }) => c.id)).toEqual([
      'backend-unit',
      'backend-integration',
      'frontend',
      'shared',
    ]);
    expect(allCommands[1].command).toBe(
      'pnpm --filter backend exec vitest run --project integration',
    );

    const staticScopeOnly = buildCommandsFromSelection({
      mode: 'affected',
      allReason: null,
      scopes: {
        tests: false,
        staticFull: true,
        deploy: false,
        frontend: false,
        workflows: false,
        prismaTypes: false,
      },
      selection: { backendUnit: [], backendIntegration: [], frontend: [], shared: [] },
    });
    expect(staticScopeOnly).toEqual([]);
  });

  it('uses a list file when the command is too long', () => {
    const manyIntegrationFiles = Array.from(
      { length: 174 },
      (_, i) => `apps/backend/src/modules/mod-${i}/feature-${i}.integration.test.ts`,
    );
    const commands = buildCommandsFromSelection({
      mode: 'affected',
      selection: {
        backendUnit: [],
        backendIntegration: manyIntegrationFiles,
        frontend: [],
        shared: [],
      },
    });

    expect(commands).toHaveLength(1);
    expect(commands[0].command).toBe('pnpm --filter backend exec vitest run --project integration');
    expect(commands[0].files).toHaveLength(174);
    expect(commands[0].fileList?.files).toHaveLength(174);
    expect(commands[0].fileList?.packageDir).toBe('apps/backend');
  });

  it('builds nothing when no package changed', () => {
    expect(buildAffectedCommands(classifyChangedFiles(['docs/x.md']))).toEqual([]);
  });

  it('covers the three packages that have unit tests', () => {
    expect(PACKAGES.map((pkg: { id: string }) => pkg.id)).toEqual([
      'backend',
      'frontend',
      'shared',
    ]);
  });
});

describe('test scripts in package.json (T-078-18, CA7)', () => {
  const repoRoot = path.resolve(__dirname, '../../../../');
  const scripts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8')).scripts;

  it('keeps pnpm test with its current meaning', () => {
    expect(scripts['test']).toBe(
      'pnpm build:shared && pnpm db:generate && pnpm -r --if-present test',
    );
  });

  it('adds test:affected and test:fast without integration or e2e tests', () => {
    expect(scripts['test:affected']).toContain('scripts/perf/test-affected.mjs');
    expect(scripts['test:fast']).toContain('test:unit');
    expect(scripts['test:fast']).not.toMatch(/integration|e2e/);
  });

  it('suggests starting postgres-test when the server does not answer (T-088-03)', async () => {
    const { inspectPostgresForAffected, probeTestPostgres } =
      await import('../../../../scripts/perf/test-affected.mjs');

    const status = await inspectPostgresForAffected(
      [{ id: 'backend-integration', requiresPostgres: true }],
      { TEST_DATABASE_URL: 'postgresql://postgres:postgres@localhost:5434/sigoa_test' },
      (env) =>
        probeTestPostgres(env, {
          openClient: async () => {
            throw new Error('ECONNREFUSED');
          },
        }),
    );

    expect(status?.reachable).toBe(false);
    expect(status?.warning).toContain('docker compose --profile test up -d postgres-test');
  });

  it('warns without failing when fsync is on (T-088-03)', async () => {
    const { inspectPostgresForAffected, probeTestPostgres } =
      await import('../../../../scripts/perf/test-affected.mjs');

    const status = await inspectPostgresForAffected(
      [{ id: 'backend-integration', requiresPostgres: true }],
      { TEST_DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/sigoa_test' },
      (env) =>
        probeTestPostgres(env, {
          openClient: async () => ({
            query: async () => ({ rows: [{ fsync: 'on' }] }),
            end: async () => {},
          }),
        }),
    );

    expect(status?.reachable).toBe(true);
    expect(status?.fsync).toBe('on');
    expect(status?.warning).toContain('fsync=on');
  });
});
