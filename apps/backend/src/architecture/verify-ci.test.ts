import { describe, expect, it } from 'vitest';
import {
  buildReport,
  evaluateJobs,
  pickRunForSha,
  validateStatus,
  // @ts-expect-error script sin archivo de declaraciones .d.ts
} from '../../../../scripts/ci/verify-ci.mjs';

describe('verify-ci script (T-088-15, T-088-16)', () => {
  it('rejects a run for another sha', () => {
    const picked = pickRunForSha(
      [
        {
          databaseId: 101,
          headSha: 'other-sha',
          status: 'completed',
          conclusion: 'success',
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      'target-sha',
    );
    expect(picked).toBeNull();
  });

  it('rejects a run in progress without watch', () => {
    const picked = pickRunForSha(
      [
        {
          databaseId: 202,
          headSha: 'target-sha',
          status: 'in_progress',
          conclusion: '',
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      'target-sha',
    );
    expect(picked?.status).toBe('in_progress');
    expect(picked?.databaseId).toBe(202);
  });

  it('accepts only success or declared skips', () => {
    const factsByJob = {
      'Lint, tipos, pruebas y build': {
        job: 'Lint, tipos, pruebas y build',
        executed: 100,
        flaky: [],
      },
      'Repetición de pruebas cambiadas': {
        job: 'Repetición de pruebas cambiadas',
        repeatedTotal: 3,
        flaky: [],
      },
    };

    const okNonDevelop = evaluateJobs(
      [
        { name: 'Lint, tipos, pruebas y build', status: 'completed', conclusion: 'success' },
        { name: 'Repetición de pruebas cambiadas', status: 'completed', conclusion: 'success' },
        { name: 'Pruebas end-to-end (Playwright)', status: 'completed', conclusion: 'skipped' },
      ],
      { baseRef: 'main', headRef: 'hotfix/1.0.1', factsByJob },
    );
    expect(okNonDevelop.ok).toBe(true);

    const failQualitySkip = evaluateJobs(
      [
        { name: 'Lint, tipos, pruebas y build', status: 'completed', conclusion: 'skipped' },
        { name: 'Repetición de pruebas cambiadas', status: 'completed', conclusion: 'success' },
      ],
      { baseRef: 'main', headRef: 'hotfix/1.0.1', factsByJob },
    );
    expect(failQualitySkip.ok).toBe(false);
  });

  it('writes the report with jobs, counts and flaky', () => {
    const factsByJob = {
      'Lint, tipos, pruebas y build': {
        job: 'Lint, tipos, pruebas y build',
        executed: 500,
        flaky: [],
      },
      'Repetición de pruebas cambiadas': {
        job: 'Repetición de pruebas cambiadas',
        repeatedTotal: 6,
        flaky: [],
      },
      'Pruebas end-to-end (Playwright)': {
        job: 'Pruebas end-to-end (Playwright)',
        executed: 70,
        flaky: [{ file: 'e2e/a.spec.ts', title: 'flaky test', attempts: 2 }],
      },
    };
    const jobsEvaluation = evaluateJobs(
      [
        {
          name: 'Lint, tipos, pruebas y build',
          status: 'completed',
          conclusion: 'success',
          startedAt: '2026-12-01T10:00:00Z',
          completedAt: '2026-12-01T10:01:30Z',
        },
        {
          name: 'Repetición de pruebas cambiadas',
          status: 'completed',
          conclusion: 'success',
          startedAt: '2026-12-01T10:00:00Z',
          completedAt: '2026-12-01T10:00:20Z',
        },
        {
          name: 'Pruebas end-to-end (Playwright)',
          status: 'completed',
          conclusion: 'success',
          startedAt: '2026-12-01T10:00:00Z',
          completedAt: '2026-12-01T10:02:00Z',
        },
      ],
      { baseRef: 'develop', factsByJob },
    );

    const report = buildReport({
      sha: 'abc1234',
      prNumber: 88,
      run: {
        databaseId: 999,
        url: 'https://github.com/org/repo/actions/runs/999',
        status: 'completed',
        conclusion: 'success',
      },
      jobsEvaluation,
      factsByJob,
    });

    expect(report.sha).toBe('abc1234');
    expect(report.prNumber).toBe(88);
    expect(report.counts).toEqual({ executed: 570, repeated: 6, flaky: 1 });
    expect(report.overallStatus).toBe('failed');
    expect(report.exitCode).toBe(1);
    expect(report.jobs[0].durationSeconds).toBe(90);
  });

  it('status rejects a dirty tree or another head', () => {
    const validReport = {
      sha: 'head-1',
      prNumber: 12,
      overallStatus: 'ok',
      exitCode: 0,
      flakyTests: [],
    };

    expect(
      validateStatus({ report: validReport, headSha: 'head-1', prNumber: 12, isCleanTree: true })
        .valid,
    ).toBe(true);

    expect(
      validateStatus({ report: validReport, headSha: 'head-1', prNumber: 12, isCleanTree: false })
        .valid,
    ).toBe(false);

    expect(
      validateStatus({ report: validReport, headSha: 'head-2', prNumber: 12, isCleanTree: true })
        .valid,
    ).toBe(false);
  });

  it('fails when facts are missing for a job that ran', () => {
    const evaluation = evaluateJobs(
      [
        { name: 'Lint, tipos, pruebas y build', status: 'completed', conclusion: 'success' },
        { name: 'Repetición de pruebas cambiadas', status: 'completed', conclusion: 'success' },
      ],
      {
        baseRef: 'develop',
        factsByJob: {
          'Repetición de pruebas cambiadas': {
            job: 'Repetición de pruebas cambiadas',
            repeatedTotal: 0,
            flaky: [],
          },
        },
        requireFacts: true,
      },
    );

    expect(evaluation.ok).toBe(false);
    expect(evaluation.missingFacts).toEqual(['Lint, tipos, pruebas y build']);
  });

  it('picks the latest run for the sha across draft and ready events', () => {
    const picked = pickRunForSha(
      [
        {
          databaseId: 301,
          headSha: 'same-sha',
          event: 'pull_request',
          status: 'completed',
          conclusion: 'success',
          createdAt: '2026-12-01T09:00:00Z',
        },
        {
          databaseId: 302,
          headSha: 'same-sha',
          event: 'pull_request_target',
          status: 'completed',
          conclusion: 'success',
          createdAt: '2026-12-01T10:30:00Z',
        },
      ],
      'same-sha',
    );
    expect(picked?.databaseId).toBe(302);
  });

  it('ignores cancelled runs', () => {
    const picked = pickRunForSha(
      [
        {
          databaseId: 401,
          headSha: 'same-sha',
          status: 'completed',
          conclusion: 'cancelled',
          createdAt: '2026-12-01T11:00:00Z',
        },
        {
          databaseId: 400,
          headSha: 'same-sha',
          status: 'completed',
          conclusion: 'success',
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      'same-sha',
    );
    expect(picked?.databaseId).toBe(400);
  });
});
