import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveBackupDir } from './backup-dir.js';

describe('resolveBackupDir (HU-096, T-096-55)', () => {
  const backendRoot = path.join('repo', 'apps', 'backend');
  const cwd = path.join('repo');

  it('defaults to <backendRoot>/backups outside Docker regardless of cwd', () => {
    expect(resolveBackupDir({ cwd, backendRoot, isDocker: false })).toBe(
      path.join(backendRoot, 'backups'),
    );
  });

  it('defaults to /backups when running inside Docker', () => {
    expect(resolveBackupDir({ cwd, backendRoot, isDocker: true })).toBe('/backups');
  });

  it('resolves a configured relative path against cwd', () => {
    expect(
      resolveBackupDir({
        configured: './custom-backups',
        cwd,
        backendRoot,
        isDocker: false,
      }),
    ).toBe(path.resolve(cwd, './custom-backups'));
  });

  it('preserves a configured absolute or POSIX path without altering it', () => {
    expect(
      resolveBackupDir({
        configured: '/data/backups',
        cwd,
        backendRoot,
        isDocker: false,
      }),
    ).toBe('/data/backups');
  });
});
