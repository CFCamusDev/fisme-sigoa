import { describe, expect, it } from 'vitest';
import {
  analyzeReport,
  fitFixedAndVariable,
  slowestFiles,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/perf/profile-integration.mjs';

function makeSyntheticReport() {
  return {
    startTime: 10_000,
    testResults: [
      {
        name: '/repo/apps/backend/src/modules/a/a.integration.test.ts',
        startTime: 25_000,
        endTime: 30_000,
        assertionResults: [
          { title: 'creates a', duration: 800 },
          { title: 'lists a', duration: 700 },
        ],
      },
      {
        name: '/repo/apps/backend/src/modules/b/b.integration.test.ts',
        startTime: 26_000,
        endTime: 46_000,
        assertionResults: [{ title: 'renders pdf', duration: 15_000 }],
      },
      {
        name: '/repo/apps/backend/src/modules/c/c.integration.test.ts',
        startTime: 30_000,
        endTime: 38_000,
        assertionResults: [{ title: 'checks c', duration: 1_000 }],
      },
    ],
  };
}

describe('profile-integration (T-087-04, CA5)', () => {
  it('separates fixed time from variable time', () => {
    const fit = fitFixedAndVariable([
      { fileCount: 1, wallTimeMs: 170_500 },
      { fileCount: 82, wallTimeMs: 211_000 },
      { fileCount: 174, wallTimeMs: 257_000 },
    ]);

    expect(fit.fixedMs).toBeCloseTo(170_000, -2);
    expect(fit.slopeMsPerFile).toBeCloseTo(500, -1);
    expect(fit.r2).toBeGreaterThan(0.99);
  });

  it('lists the slowest files and computes theoretical minimum', () => {
    const report = makeSyntheticReport();
    const slowest = slowestFiles(report, 2);

    expect(slowest).toHaveLength(2);
    expect(slowest[0].file).toBe('src/modules/b/b.integration.test.ts');
    expect(slowest[0].durationMs).toBe(20_000);
    expect(slowest[0].overheadMs).toBe(5_000);
    expect(slowest[0].slowestTest.durationMs).toBe(15_000);
    expect(slowest[1].file).toBe('src/modules/c/c.integration.test.ts');

    const analysis = analyzeReport(report, {
      wallTimeMs: 40_000,
      runStartTimeMs: 10_000,
      workers: 4,
    });
    expect(analysis.fileCount).toBe(3);
    expect(analysis.totalTests).toBe(4);
    expect(analysis.startupAndSetupMs).toBe(15_000);
    expect(analysis.executionSpanMs).toBe(21_000);
    expect(analysis.teardownMs).toBe(4_000);
    expect(analysis.theoreticalMinMs).toBe(20_000);
  });
});
