import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const BASELINE_PATH = resolve(REPO_ROOT, 'scripts/perf/baseline-2026-12-01.json');
const FINAL_PATH = resolve(REPO_ROOT, 'scripts/perf/final-2026-12-01.json');

const FORBIDDEN_PATTERNS = [
  /[A-Za-z]:\\Users\\/i,
  /\/Users\/[A-Za-z0-9._-]+/,
  /\/home\/[A-Za-z0-9._-]+/,
  /DESKTOP-[A-Z0-9]+/i,
  /LAPTOP-[A-Z0-9]+/i,
  /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
];

describe('HU-088 perf baseline and final report files (T-088-01)', () => {
  it('has the required keys and no local paths or machine names', () => {
    const raw = readFileSync(BASELINE_PATH, 'utf8');
    const data = JSON.parse(raw) as Record<string, unknown>;

    expect(Object.keys(data)).toEqual(
      expect.arrayContaining([
        'date',
        'hu',
        'commit',
        'environment',
        'commands',
        'local',
        'ci',
        'targets',
      ]),
    );
    expect(data.hu).toBe('HU-088');
    expect(typeof data.commit).toBe('string');
    expect((data.commit as string).length).toBeGreaterThanOrEqual(7);

    const env = data.environment as Record<string, unknown>;
    expect(env).toHaveProperty('os');
    expect(env).toHaveProperty('cpuCores');
    expect(env).toHaveProperty('memoryGB');

    const local = data.local as Record<string, unknown>;
    expect(local).toHaveProperty('integrationFull');
    expect(local).toHaveProperty('verifyPrQuick');

    const ci = data.ci as Record<string, unknown>;
    expect(ci).toHaveProperty('totalSeconds');
    expect(ci).toHaveProperty('jobs');

    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(raw).not.toMatch(pattern);
    }
  });

  it('final report mirrors the baseline keys', () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Record<string, unknown>;
    const finalRaw = readFileSync(FINAL_PATH, 'utf8');
    const finalData = JSON.parse(finalRaw) as Record<string, unknown>;

    expect(Object.keys(finalData)).toEqual(Object.keys(baseline));
    expect(finalData.hu).toBe(baseline.hu);
    expect(Object.keys(finalData.targets as Record<string, unknown>)).toEqual(
      Object.keys(baseline.targets as Record<string, unknown>),
    );

    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(finalRaw).not.toMatch(pattern);
    }
  });
});
