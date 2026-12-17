import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCombinedLocalReport,
  buildRerunPlan,
  evaluateRerunThreshold,
  validateCombinedLocalEvidence,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/rerun-failed.mjs';
import {
  planWorkspacePreparation,
  shouldSkipDisposableMigration,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/prep-cache.mjs';

function makeBaseReport(overrides: Record<string, unknown> = {}) {
  return {
    mode: 'local',
    branch: 'feature/HU-090-test',
    headSha: 'aaa1111',
    completedAt: new Date().toISOString(),
    cleanWorkingTree: true,
    overallStatus: 'failed',
    testDatabase: { reachable: true, fsync: 'off' },
    checks: [
      {
        id: 'unit-tests',
        group: 'cobertura',
        parallelGroup: 'cobertura',
        status: 'failed',
        error: 'apps/backend/src/modules/users/application/create-user.test.ts failed',
      },
    ],
    ...overrides,
  };
}

describe('rerun-failed (HU-090, CA2, CA3, CA4)', () => {
  it('plans only failed checks and affected tests', () => {
    const baseReport = makeBaseReport();
    const threshold = evaluateRerunThreshold({
      baseReport,
      currentHeadSha: 'bbb2222',
      currentBranch: 'feature/HU-090-test',
      fixDiffFiles: ['apps/backend/src/modules/users/application/create-user.ts'],
      fixCommits: ['fix(users): handle empty email'],
      declaredCauses: 1,
      selectionResult: {
        mode: 'affected',
        selection: {
          backendUnit: ['apps/backend/src/modules/users/application/create-user.test.ts'],
          backendIntegration: [],
          frontend: [],
          shared: [],
          e2e: { scope: 'none', reason: 'Sin cambios E2E' },
        },
      },
    });

    expect(threshold.decision).toBe('partial');

    const plan = buildRerunPlan({
      baseReport,
      thresholdResult: threshold,
      selectionResult: {
        selection: {
          backendUnit: ['apps/backend/src/modules/users/application/create-user.test.ts'],
          backendIntegration: [],
          frontend: [],
          shared: [],
          e2e: { scope: 'none' },
        },
      },
      fixDiffFiles: ['apps/backend/src/modules/users/application/create-user.ts'],
    });

    expect(plan.onlyCheckIds).toEqual(
      expect.arrayContaining(['unit-tests', 'format', 'lint', 'typecheck']),
    );
    expect(plan.onlyCheckIds).not.toContain('e2e');
    expect(plan.onlyCheckIds).not.toContain('integration-tests');
    expect(plan.failedTestFiles).toEqual([
      'apps/backend/src/modules/users/application/create-user.test.ts',
    ]);
  });

  it('refuses partial rerun for each threshold condition', () => {
    // Condición 1: 3+ causas
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport(),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['apps/backend/src/a.ts'],
        fixCommits: ['fix(users): fix a'],
        declaredCauses: 3,
      }).decision,
    ).toBe('full');

    // Condición 2: 2+ grupos fallidos
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport({
          checks: [
            { id: 'unit-tests', parallelGroup: 'cobertura', status: 'failed' },
            { id: 'integration-tests', parallelGroup: 'integracion', status: 'failed' },
          ],
        }),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['apps/backend/src/a.ts'],
        fixCommits: ['fix(users): fix a'],
      }).decision,
    ).toBe('full');

    // Condición 3: archivo transversal
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport(),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['packages/shared/src/users.ts'],
        fixCommits: ['fix(shared): update schema'],
      }).decision,
    ).toBe('full');

    // Condición 4: > 10 archivos y contrato
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport(),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: Array.from({ length: 11 }, (_, i) => `apps/backend/src/f${i}.ts`),
        fixCommits: ['fix(users): many files'],
      }).decision,
    ).toBe('full');
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport(),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['apps/backend/openapi/openapi.json'],
        fixCommits: ['fix(api): update openapi'],
      }).decision,
    ).toBe('full');

    // Condición 5: fallo de infraestructura
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport({
          checks: [
            {
              id: 'integration-tests',
              parallelGroup: 'integracion',
              status: 'failed',
              error: 'ECONNREFUSED 127.0.0.1:5434',
            },
          ],
        }),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['apps/backend/src/a.ts'],
        fixCommits: ['fix(users): retry'],
      }).decision,
    ).toBe('full');

    // Condición 6: > 24 h, otra rama, o commit no fix(...)
    const oldDate = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport({ completedAt: oldDate }),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['apps/backend/src/a.ts'],
        fixCommits: ['fix(users): late'],
      }).decision,
    ).toBe('full');
    expect(
      evaluateRerunThreshold({
        baseReport: makeBaseReport(),
        currentHeadSha: 'bbb2222',
        currentBranch: 'feature/HU-090-test',
        fixDiffFiles: ['apps/backend/src/a.ts'],
        fixCommits: ['feat(users): add something else'],
      }).decision,
    ).toBe('full');
  });

  it('rejects underdeclared causes', () => {
    const res = evaluateRerunThreshold({
      baseReport: makeBaseReport({
        checks: [
          { id: 'lint', parallelGroup: 'estaticas', status: 'failed' },
          { id: 'unit-tests', parallelGroup: 'cobertura', status: 'failed' },
        ],
      }),
      currentHeadSha: 'bbb2222',
      currentBranch: 'feature/HU-090-test',
      fixDiffFiles: ['apps/backend/src/a.ts'],
      fixCommits: ['fix(users): fix'],
      declaredCauses: 1,
    });
    expect(res.decision).toBe('full');
  });

  it('blocks third round on the same cause', () => {
    const res = evaluateRerunThreshold({
      baseReport: makeBaseReport({ combined: true, round: 2 }),
      currentHeadSha: 'ccc3333',
      currentBranch: 'feature/HU-090-test',
      fixDiffFiles: ['apps/backend/src/a.ts'],
      fixCommits: ['fix(users): third attempt'],
    });
    expect(res.decision).toBe('blocked');
    expect(res.blocked).toBe(true);
  });

  it('accepts combined evidence only for fix-only diffs on a clean head', () => {
    const baseReport = makeBaseReport();
    const combined = buildCombinedLocalReport({
      baseReport,
      rerunReport: {
        mode: 'local',
        branch: 'feature/HU-090-test',
        headSha: 'bbb2222',
        completedAt: new Date().toISOString(),
        cleanWorkingTree: true,
        overallStatus: 'ok',
        checks: [],
      },
      declaredCauses: 1,
      plan: { onlyCheckIds: ['unit-tests'], explain: ['Decisión: partial'] },
      fixCommits: ['fix(users): handle empty email'],
    });

    expect(
      validateCombinedLocalEvidence(combined, {
        currentHeadSha: 'bbb2222',
        isTreeClean: true,
      }).valid,
    ).toBe(true);

    expect(
      validateCombinedLocalEvidence(combined, {
        currentHeadSha: 'ccc3333',
        isTreeClean: true,
      }).valid,
    ).toBe(false);

    expect(
      validateCombinedLocalEvidence(combined, { currentHeadSha: 'bbb2222', isTreeClean: true }, [
        'feat(users): non fix commit',
      ]).valid,
    ).toBe(false);
  });

  it('skips disposable migration when hash matches template', () => {
    const res = shouldSkipDisposableMigration({
      mode: 'local',
      isCi: false,
      isClean: false,
      templatePreparedHash: 'abc12345',
      currentPrismaHash: 'abc12345',
    });
    expect(res.skip).toBe(true);
    expect(res.reason).toContain('abc12345');
  });

  it('runs everything in standard full and clean modes', () => {
    for (const opts of [
      { mode: 'standard', isCi: false, isClean: false },
      { mode: 'full', isCi: false, isClean: false },
      { mode: 'local', isCi: false, isClean: true },
      { mode: 'local', isCi: true, isClean: false },
    ]) {
      expect(
        shouldSkipDisposableMigration({
          ...opts,
          templatePreparedHash: 'abc12345',
          currentPrismaHash: 'abc12345',
        }).skip,
      ).toBe(false);
    }
  });

  it('skips build shared and db generate when hashes match', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sigoa-prep-cache-'));
    try {
      fs.mkdirSync(path.join(tmpRoot, 'packages', 'shared', 'src'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'packages', 'shared', 'dist'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'apps', 'backend', 'prisma'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'apps', 'backend', 'src', 'shared', 'prisma', 'generated'), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(tmpRoot, 'packages', 'shared', 'src', 'index.ts'),
        'export const a = 1;\n',
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'packages', 'shared', 'package.json'),
        '{"name":"shared"}\n',
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'apps', 'backend', 'prisma', 'schema.prisma'),
        'datasource db {}\n',
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'apps', 'backend', 'prisma.config.ts'),
        'export default {};\n',
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'apps', 'backend', 'package.json'),
        '{"name":"backend"}\n',
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'apps', 'backend', 'src', 'shared', 'prisma', 'generated', 'client.ts'),
        'export const PrismaClient = {};\n',
      );

      const first = planWorkspacePreparation({ root: tmpRoot, mode: 'local' });
      expect(first.skipAll).toBe(false);
      first.writeCache();

      const second = planWorkspacePreparation({ root: tmpRoot, mode: 'local' });
      expect(second.skipAll).toBe(true);
      expect(second.reason).toContain('Preparación omitida por caché');

      const standardRun = planWorkspacePreparation({ root: tmpRoot, mode: 'standard' });
      expect(standardRun.skipAll).toBe(false);
      expect(standardRun.command).toBe('pnpm build:shared && pnpm db:generate');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('rerun-failed timeout apart from infra (HU-094, CA2)', () => {
  const common = {
    currentHeadSha: 'aaa1111',
    currentBranch: 'feature/HU-090-test',
    fixDiffFiles: [] as string[],
    fixCommits: [] as string[],
    declaredCauses: 1,
  };
  const timedOutCheck = (id: string, group: string, extra: Record<string, unknown> = {}) => ({
    id,
    group,
    parallelGroup: group,
    status: 'failed',
    timedOut: true,
    error: 'Tiempo agotado (600000 ms).',
    ...extra,
  });

  it('classifies a timed out group with a reachable database as timeout and repeats only that group', () => {
    const baseReport = makeBaseReport({
      checks: [timedOutCheck('integration-tests', 'integracion')],
    });
    const threshold = evaluateRerunThreshold({ ...common, baseReport });

    expect(threshold.decision).toBe('partial');
    expect(threshold.thresholdRule).toBe('timeout-rerun');
    expect(threshold.summary.infraFailure).toBe(false);
    expect(threshold.summary.timeoutChecks).toEqual(['integration-tests']);

    const plan = buildRerunPlan({
      baseReport,
      thresholdResult: threshold,
      selectionResult: { mode: 'affected', selection: { backendUnit: ['x.test.ts'] } },
      fixDiffFiles: [],
    });
    expect(plan.onlyCheckIds).toEqual(['integration-tests']);
    expect(plan.explain.join('\n')).toContain('Tiempo agotado');
    expect(plan.explain.join('\n')).toContain('integration-tests');
  });

  it('recognizes the timeout from the error text when the flag is missing', () => {
    const { timedOut: _timedOut, ...withoutFlag } = timedOutCheck('e2e', 'e2e');
    const threshold = evaluateRerunThreshold({
      ...common,
      baseReport: makeBaseReport({ checks: [withoutFlag] }),
    });
    expect(threshold.thresholdRule).toBe('timeout-rerun');
  });

  it('repeats only the timed out groups even when two groups were cut', () => {
    const threshold = evaluateRerunThreshold({
      ...common,
      baseReport: makeBaseReport({
        checks: [timedOutCheck('integration-tests', 'integracion'), timedOutCheck('e2e', 'e2e')],
      }),
    });
    expect(threshold.decision).toBe('partial');
    expect(threshold.summary.timeoutChecks).toEqual(['e2e', 'integration-tests']);
  });

  it('keeps database down, busy port and killed process as infra', () => {
    const cases: Array<Record<string, unknown>> = [
      makeBaseReport({
        testDatabase: { reachable: false },
        checks: [timedOutCheck('integration-tests', 'integracion')],
      }),
      makeBaseReport({
        checks: [
          {
            id: 'e2e',
            parallelGroup: 'e2e',
            status: 'failed',
            error: 'listen EADDRINUSE: address already in use :::3000',
          },
        ],
      }),
      makeBaseReport({
        checks: [
          {
            id: 'integration-tests',
            parallelGroup: 'integracion',
            status: 'failed',
            error: 'Command was killed with SIGKILL',
          },
        ],
      }),
      makeBaseReport({
        checks: [
          {
            id: 'integration-tests',
            parallelGroup: 'integracion',
            status: 'failed',
            error: 'connect ETIMEDOUT 127.0.0.1:5434',
          },
        ],
      }),
    ];
    for (const baseReport of cases) {
      const threshold = evaluateRerunThreshold({
        ...common,
        fixDiffFiles: ['apps/backend/src/a.ts'],
        fixCommits: ['fix(users): retry'],
        baseReport,
      });
      expect(threshold.decision).toBe('full');
      expect(threshold.thresholdRule).toBe('condition-5-infra');
    }
  });

  it('lets infra win when a timeout and an infra failure coexist', () => {
    const threshold = evaluateRerunThreshold({
      ...common,
      baseReport: makeBaseReport({
        checks: [
          timedOutCheck('integration-tests', 'integracion'),
          { id: 'e2e', parallelGroup: 'e2e', status: 'failed', error: 'EADDRINUSE' },
        ],
      }),
    });
    expect(threshold.decision).toBe('full');
    expect(threshold.thresholdRule).toBe('condition-5-infra');
  });

  it('does not use the timeout shortcut when a real test failure or a fix is present', () => {
    const withFailure = evaluateRerunThreshold({
      ...common,
      fixDiffFiles: ['apps/backend/src/modules/users/application/create-user.ts'],
      fixCommits: ['fix(users): handle empty email'],
      baseReport: makeBaseReport({
        checks: [
          timedOutCheck('integration-tests', 'integracion'),
          {
            id: 'unit-tests',
            parallelGroup: 'cobertura',
            status: 'failed',
            error: 'apps/backend/src/modules/users/application/create-user.test.ts failed',
          },
        ],
      }),
    });
    expect(withFailure.thresholdRule).not.toBe('timeout-rerun');

    const withFix = evaluateRerunThreshold({
      ...common,
      fixDiffFiles: ['apps/backend/src/a.ts'],
      fixCommits: ['fix(users): speed up'],
      baseReport: makeBaseReport({
        checks: [timedOutCheck('integration-tests', 'integracion')],
      }),
    });
    expect(withFix.thresholdRule).not.toBe('timeout-rerun');
  });
});
