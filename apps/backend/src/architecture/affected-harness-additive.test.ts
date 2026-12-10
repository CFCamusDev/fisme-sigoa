import { describe, expect, it } from 'vitest';
import {
  runAdditiveCases,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/perf/affected-harness-additive.mjs';
import {
  parseArgs,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/perf/affected-harness.mjs';

type HarnessCase = {
  id: string;
  omissions: number;
  omittedTests: string[];
  omittedSpecs: string[];
  expectOmissions: boolean;
  ok: boolean;
};

describe('affected harness additive cases (HU-094, CA6)', () => {
  const report = runAdditiveCases() as { cases: HarnessCase[]; omissions: number; ok: boolean };

  it('reports zero omissions for cases a to d', () => {
    const real = report.cases.filter((item) => !item.expectOmissions);
    expect(real.map((item) => item.id)).toEqual([
      'a-existing-module-with-additive-mount',
      'b-prisma-parent-of-new-foreign-key',
      'c-shared-new-schema-next-to-existing',
      'd-non-additive-line-in-routes',
    ]);
    for (const item of real) {
      expect(item.omittedTests, item.id).toEqual([]);
      expect(item.omittedSpecs, item.id).toEqual([]);
      expect(item.ok, item.id).toBe(true);
    }
    expect(report.omissions).toBe(0);
    expect(report.ok).toBe(true);
  });

  it('flags a spec wrongly mapped to the module', () => {
    const mismapped = report.cases.find((item) => item.id === 'e-spec-wrongly-mapped-to-module');
    expect(mismapped?.expectOmissions).toBe(true);
    expect(mismapped?.omittedSpecs).toEqual(['gamma-flow.spec.ts']);
    expect(mismapped?.omissions).toBeGreaterThan(0);
  });

  it('accepts the additive mode on the command line', () => {
    expect(parseArgs(['--mode', 'additive']).mode).toBe('additive');
    expect(() => parseArgs(['--mode', 'other'])).toThrow(/additive/);
  });
});
