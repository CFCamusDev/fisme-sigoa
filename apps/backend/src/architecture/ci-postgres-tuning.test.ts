import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error script sin archivo de declaraciones .d.ts
import { checkWorkflowDrift } from '../../../../scripts/ci/verify-pr-local.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const PR_CHECKS_PATH = resolve(REPO_ROOT, '.github/workflows/pr-checks.yml');
const RELEASE_PATH = resolve(REPO_ROOT, '.github/workflows/release.yml');

function extractJobBlock(content: string, jobId: string): string {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const startIdx = lines.findIndex((line) => new RegExp(`^  ${jobId}:\\s*$`).test(line));
  if (startIdx === -1) return '';
  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[i] ?? '')) {
      endIdx = i;
      break;
    }
  }
  return lines.slice(startIdx, endIdx).join('\n');
}

describe('CI PostgreSQL durability tuning (T-088-04)', () => {
  const prChecks = readFileSync(PR_CHECKS_PATH, 'utf8');
  const release = readFileSync(RELEASE_PATH, 'utf8');

  it('tunes every postgres service right after it starts', () => {
    for (const jobId of ['integracion', 'aislamiento', 'e2e-shards']) {
      const block = extractJobBlock(prChecks, jobId);
      expect(block).toContain('services:\n      postgres:');
      expect(block).toContain('Ajustar PostgreSQL de pruebas');
      expect(block).toContain('ALTER SYSTEM SET fsync=off');
      expect(block).toContain('ALTER SYSTEM SET synchronous_commit=off');
      expect(block).toContain('ALTER SYSTEM SET full_page_writes=off');
      expect(block).toContain('SELECT pg_reload_conf()');

      const tuneIdx = block.indexOf('Ajustar PostgreSQL de pruebas');
      const checkoutIdx = block.indexOf('actions/checkout');
      expect(tuneIdx).toBeGreaterThan(-1);
      expect(tuneIdx).toBeLessThan(checkoutIdx);
    }

    const drift = checkWorkflowDrift(prChecks);
    expect(drift.inParity).toBe(true);
  });

  it('prints fsync in the job log', () => {
    for (const jobId of ['integracion', 'aislamiento', 'e2e-shards']) {
      const block = extractJobBlock(prChecks, jobId);
      expect(block).toContain('SHOW fsync');
    }
  });

  it('release workflow has no postgres service', () => {
    expect(release).not.toMatch(/^\s*postgres:\s*$/m);
    expect(release).not.toContain('image: postgres:');
  });
});
