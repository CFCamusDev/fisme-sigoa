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

describe('pr-checks.yml image job scope (T-088-08)', () => {
  const workflow = readFileSync(WORKFLOW_PATH, 'utf8');

  it('keeps the job name', () => {
    const block = extractJobBlock(workflow, 'imagenes');
    expect(block).toContain('name: Construcción, endurecimiento e imágenes Docker');
    expect(block).toContain('node scripts/ci/image-scope.mjs');
    expect(block).toContain("if: steps.scope.outputs.run == 'true'");
    expect(checkWorkflowDrift(workflow).inParity).toBe(true);
  });
});
