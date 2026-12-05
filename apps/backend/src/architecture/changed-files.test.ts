import { describe, expect, it, vi } from 'vitest';

import {
  GH_API_MAX_BUFFER,
  createGhRunner,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/changed-files.mjs';

describe('changed-files gh runner', () => {
  it('raises the output limit so large pull requests can be listed', () => {
    const spawn = vi.fn().mockReturnValue({ status: 0, stdout: '[]', stderr: '' });

    const result = createGhRunner(spawn)(['api', 'repos/example/repo/pulls/1/files']);

    expect(result.status).toBe(0);
    expect(spawn).toHaveBeenCalledTimes(1);
    const options = spawn.mock.calls[0]?.[2] as { maxBuffer: number; shell: boolean };
    expect(options.maxBuffer).toBe(GH_API_MAX_BUFFER);
    expect(options.maxBuffer).toBeGreaterThanOrEqual(64 * 1024 * 1024);
    expect(options.shell).toBe(false);
  });
});
