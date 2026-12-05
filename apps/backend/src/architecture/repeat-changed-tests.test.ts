import { describe, expect, it } from 'vitest';
import {
  buildRepeatCommands,
  e2eDatabaseEnv,
  selectChangedRepeatableTests,
  // @ts-expect-error script sin archivo de declaraciones .d.ts
} from '../../../../scripts/ci/repeat-changed-tests.mjs';

describe('repeat-changed-tests script (T-088-13)', () => {
  it('selects only new or modified integration and e2e files', () => {
    const selected = selectChangedRepeatableTests([
      { filename: 'apps/backend/src/modules/users/users.integration.test.ts', status: 'added' },
      { filename: 'apps/backend/src/modules/users/users.test.ts', status: 'modified' },
      { filename: 'apps/frontend/e2e/users.spec.ts', status: 'modified' },
      { filename: 'apps/frontend/src/App.tsx', status: 'modified' },
    ]);

    expect(selected).toEqual({
      integration: ['apps/backend/src/modules/users/users.integration.test.ts'],
      e2e: ['apps/frontend/e2e/users.spec.ts'],
    });
  });

  it('ignores deleted files', () => {
    const selected = selectChangedRepeatableTests([
      { filename: 'apps/backend/src/modules/old/old.integration.test.ts', status: 'removed' },
      { filename: 'apps/frontend/e2e/old.spec.ts', status: 'removed' },
    ]);

    expect(selected).toEqual({ integration: [], e2e: [] });
  });

  it('reports nothing to repeat without changes', () => {
    const selected = selectChangedRepeatableTests([]);
    expect(buildRepeatCommands(selected)).toEqual([]);
  });

  it('builds shuffle and repeat-each commands', () => {
    const commands = buildRepeatCommands({
      integration: ['apps/backend/src/a.integration.test.ts'],
      e2e: ['apps/frontend/e2e/b.spec.ts'],
    });

    const intCmds = commands.filter((c: { kind: string }) => c.kind === 'integration');
    const e2eCmds = commands.filter((c: { kind: string }) => c.kind === 'e2e');

    expect(intCmds).toHaveLength(3);
    expect(intCmds[0].command).toContain('--project integration --sequence.shuffle');
    expect(intCmds[0].command).toContain('src/a.integration.test.ts');

    expect(e2eCmds).toHaveLength(1);
    expect(e2eCmds[0].command).toContain('--repeat-each=3 --retries=0');
    expect(e2eCmds[0].command).toContain('e2e/b.spec.ts');
  });

  it('uses a list file for long selections', () => {
    const commands = buildRepeatCommands(
      {
        integration: [
          'apps/backend/src/modules/a/first.integration.test.ts',
          'apps/backend/src/modules/b/second.integration.test.ts',
        ],
        e2e: [],
      },
      { maxCommandLength: 40 },
    );

    expect(commands).toHaveLength(3);
    expect(commands[0].fileList).toEqual({
      files: [
        'src/modules/a/first.integration.test.ts',
        'src/modules/b/second.integration.test.ts',
      ],
      packageDir: 'apps/backend',
    });
  });

  it('runs e2e on its own database so integration leftovers cannot leak into it', () => {
    const env = e2eDatabaseEnv({
      DATABASE_URL: 'postgresql://localhost:5432/oeag_test?schema=public',
    });

    expect(env.DATABASE_URL).toBe('postgresql://localhost:5432/oeag_e2e_test?schema=public');
    expect(env.TEST_DATABASE_URL).toBe(env.DATABASE_URL);
  });

  it('prefers TEST_DATABASE_URL and leaves the environment untouched without a url', () => {
    expect(
      e2eDatabaseEnv({
        TEST_DATABASE_URL: 'postgresql://localhost:5434/sigoa_test',
        DATABASE_URL: 'postgresql://localhost:5432/other_test',
      }).TEST_DATABASE_URL,
    ).toBe('postgresql://localhost:5434/sigoa_e2e_test');
    expect(e2eDatabaseEnv({})).toEqual({});
  });
});
