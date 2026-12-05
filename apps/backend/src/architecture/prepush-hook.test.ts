import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const PRE_PUSH_PATH = resolve(REPO_ROOT, '.husky/pre-push');

describe('pre-push hook (T-088-09)', () => {
  const hook = readFileSync(PRE_PUSH_PATH, 'utf8');

  it('blocks direct pushes to main and develop', () => {
    expect(hook).toContain('refs/heads/main|refs/heads/develop');
    expect(hook).toContain('exit 1');
  });

  it('runs only the minimal gate', () => {
    expect(hook).toContain('pnpm verify:gate');
    expect(hook).not.toContain('verify:pr:quick');
    expect(hook).not.toContain('verify:pr:full');
  });

  it('no longer consults verify:pr:status', () => {
    expect(hook).not.toContain('verify:pr:status');
  });
});
