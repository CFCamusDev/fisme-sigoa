import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createContentReader,
  createVirtualContentReader,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/content-reader.mjs';

function initTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigoa-content-reader-'));
  const git = (args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.email=test@example.com', '-c', 'user.name=Test User', ...args],
      { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
  git(['init', '-b', 'develop']);
  return { dir, git };
}

describe('content-reader (T-086-07a)', () => {
  it('reads contents from a commit and from the working tree', () => {
    const { dir, git } = initTempRepo();
    try {
      const target = path.join(dir, 'package.json');
      fs.writeFileSync(target, '{"name":"v1"}\n', 'utf8');
      git(['add', 'package.json']);
      git(['commit', '-m', 'chore: v1']);
      const v1Sha = git(['rev-parse', 'HEAD']).trim();

      fs.writeFileSync(target, '{"name":"v2"}\n', 'utf8');
      git(['add', 'package.json']);
      git(['commit', '-m', 'chore: v2']);
      const v2Sha = git(['rev-parse', 'HEAD']).trim();

      fs.writeFileSync(target, '{"name":"working"}\n', 'utf8');

      const workingReader = createContentReader({ root: dir, baseRef: v1Sha });
      expect(workingReader.readBase('package.json')).toBe('{"name":"v1"}\n');
      expect(workingReader.readHead('package.json')).toBe('{"name":"working"}\n');
      expect(workingReader.readBase('missing.txt')).toBeNull();
      expect(workingReader.readHead('missing.txt')).toBeNull();

      const commitReader = createContentReader({ root: dir, baseRef: v1Sha, headRef: v2Sha });
      expect(commitReader.readBase('package.json')).toBe('{"name":"v1"}\n');
      expect(commitReader.readHead('package.json')).toBe('{"name":"v2"}\n');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);

  it('throws on invalid git refs and supports virtual content readers', () => {
    const { dir, git } = initTempRepo();
    try {
      fs.writeFileSync(path.join(dir, 'a.txt'), 'hello\n', 'utf8');
      git(['add', 'a.txt']);
      git(['commit', '-m', 'chore: init']);

      const badReader = createContentReader({ root: dir, baseRef: 'nonexistent-ref-xyz' });
      expect(() => badReader.readBase('a.txt')).toThrow();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }

    const virtual = createVirtualContentReader({
      base: { 'package.json': '{"a":1}' },
      head: { 'package.json': '{"a":2}' },
    });
    expect(virtual.readBase('package.json')).toBe('{"a":1}');
    expect(virtual.readHead('package.json')).toBe('{"a":2}');
    expect(virtual.readBase('other.json')).toBeNull();
  }, 15_000);
});
