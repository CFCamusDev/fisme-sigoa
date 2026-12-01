import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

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

describe('E2E and integration shard matrix consistency (T-088-11)', () => {
  const workflow = readFileSync(WORKFLOW_PATH, 'utf8');

  it('matrix size matches the shard count in the job name', () => {
    const e2eBlock = extractJobBlock(workflow, 'e2e-shards');
    const matrixMatch = e2eBlock.match(/shard:\s*\[([^\]]+)\]/);
    expect(matrixMatch).not.toBeNull();
    const shards = (matrixMatch?.[1] ?? '').split(',').map((s) => Number(s.trim()));
    expect(shards.length).toBeGreaterThanOrEqual(2);
    expect(shards).toEqual(Array.from({ length: shards.length }, (_, i) => i + 1));

    const envMatch = e2eBlock.match(/SHARDS:\s*(\d+)/);
    expect(envMatch).not.toBeNull();
    expect(Number(envMatch![1])).toBe(shards.length);

    expect(e2eBlock).toContain(`E2E · Shard \${{ matrix.shard }}/${shards.length}`);
    expect(e2eBlock).toContain(
      `Ejecutar pruebas E2E (shard \${{ matrix.shard }}/${shards.length})`,
    );
  });
});
