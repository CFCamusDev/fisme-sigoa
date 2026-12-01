import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const ACTION_PATH = resolve(REPO_ROOT, '.github/actions/playwright-browsers/action.yml');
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

describe('Playwright browser cache composite action (T-088-07)', () => {
  const actionYml = readFileSync(ACTION_PATH, 'utf8');
  const workflowYml = readFileSync(WORKFLOW_PATH, 'utf8');

  it('keys the browser cache by the exact playwright version', () => {
    expect(actionYml).toContain('playwright --version');
    expect(actionYml).toContain('uses: actions/cache@v4');
    expect(actionYml).toContain('path: ~/.cache/ms-playwright');
    expect(actionYml).toContain(
      'key: playwright-${{ runner.os }}-${{ steps.pw-version.outputs.version }}',
    );
  });

  it('installs only system dependencies on a cache hit', () => {
    expect(actionYml).toContain("if: steps.cache-playwright.outputs.cache-hit == 'true'");
    expect(actionYml).toContain('playwright install-deps chromium');
    expect(actionYml).toContain("if: steps.cache-playwright.outputs.cache-hit != 'true'");
    expect(actionYml).toContain('playwright install --with-deps chromium');
  });

  it('is used by e2e, isolation and repeat jobs', () => {
    for (const jobId of ['aislamiento', 'e2e-shards', 'repeticion']) {
      const block = extractJobBlock(workflowYml, jobId);
      expect(block).toContain('uses: ./.github/actions/playwright-browsers');
      expect(block).not.toContain('playwright install --with-deps chromium');
    }
  });
});
