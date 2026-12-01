import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error script sin archivo de declaraciones .d.ts
import { checkWorkflowDrift } from '../../../../scripts/ci/verify-pr-local.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const WORKFLOW_PATH = resolve(REPO_ROOT, '.github/workflows/pr-checks.yml');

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

describe('pr-checks.yml repeat changed tests job (T-088-13)', () => {
  const workflow = readFileSync(WORKFLOW_PATH, 'utf8');

  it('is required by calidad and e2e without renaming them', () => {
    const calidadBlock = extractJobBlock(workflow, 'calidad');
    expect(calidadBlock).toContain('name: Lint, tipos, pruebas y build');
    expect(calidadBlock).toMatch(/needs:.*repeticion/);

    const e2eBlock = extractJobBlock(workflow, 'e2e');
    expect(e2eBlock).toContain('name: Pruebas end-to-end (Playwright)');
    expect(e2eBlock).toMatch(/needs:.*repeticion/);

    expect(checkWorkflowDrift(workflow).inParity).toBe(true);
  });

  it('never skips the job', () => {
    const repeatBlock = extractJobBlock(workflow, 'repeticion');
    expect(repeatBlock).toContain('name: Repetición de pruebas cambiadas');
    expect(repeatBlock).toContain('services:\n      postgres:');
    expect(repeatBlock).toContain('Ajustar PostgreSQL de pruebas');
    const beforeSteps = repeatBlock.split('steps:')[0] ?? '';
    expect(beforeSteps).not.toMatch(/^\s*if:/m);
  });
});
