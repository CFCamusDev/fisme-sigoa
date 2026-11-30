import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FILE_LIST_ENV,
  assertListCoverage,
  narrowCoverageInclude,
  narrowInclude,
  resetFileListExitHandlersForTests,
  writeFileList,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/vitest-file-list.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const backendDir = path.join(repoRoot, 'apps', 'backend');

describe('vitest-file-list (T-087-03, CA4)', () => {
  afterEach(() => {
    resetFileListExitHandlersForTests();
  });

  it('creates a distinct file per call', () => {
    const sample = 'src/architecture/vitest-file-list.test.ts';
    const first = writeFileList({ files: [sample], cwd: backendDir });
    const second = writeFileList({ files: [sample], cwd: backendDir });

    expect(first.path).not.toBe(second.path);
    expect(fs.existsSync(first.path)).toBe(true);
    expect(fs.existsSync(second.path)).toBe(true);
    expect(first.env[FILE_LIST_ENV]).toBe(first.path);

    first.cleanup();
    second.cleanup();
  });

  it('cleans up twice without failing', () => {
    const sample = 'src/architecture/vitest-file-list.test.ts';
    const handle = writeFileList({ files: [sample], cwd: backendDir });
    expect(fs.existsSync(handle.path)).toBe(true);

    handle.cleanup();
    expect(fs.existsSync(handle.path)).toBe(false);
    expect(() => handle.cleanup()).not.toThrow();
  });

  it('narrows each project to exactly the listed files', () => {
    const unitFile = 'src/architecture/vitest-file-list.test.ts';
    const handle = writeFileList({ files: [unitFile], cwd: backendDir });
    try {
      const narrowedUnit = narrowInclude(['src/**/*.test.ts', 'openapi/**/*.test.ts'], {
        cwd: backendDir,
        env: handle.env,
        exclude: ['src/**/*.integration.test.ts'],
      });
      const narrowedIntegration = narrowInclude(['src/**/*.integration.test.ts'], {
        cwd: backendDir,
        env: handle.env,
      });

      expect(narrowedUnit).toEqual([unitFile]);
      expect(narrowedIntegration).toEqual([]);
    } finally {
      handle.cleanup();
    }
  });

  it('keeps the default include without the variable', () => {
    const defaults = ['src/**/*.test.ts', 'openapi/**/*.test.ts'];
    const result = narrowInclude(defaults, { cwd: backendDir, env: {} });
    expect(result).toBe(defaults);

    const covDefaults = ['src/modules/*/domain/**/*.ts'];
    expect(narrowCoverageInclude(covDefaults, { cwd: backendDir, env: {} })).toBe(covDefaults);
  });

  it('fails when a listed file matches no project', () => {
    expect(() =>
      assertListCoverage(
        ['src/architecture/vitest-file-list.test.ts', 'src/not-a-test-file.ts'],
        [
          {
            name: 'unit',
            include: ['src/**/*.test.ts'],
            exclude: ['src/**/*.integration.test.ts'],
          },
          {
            name: 'integration',
            include: ['src/**/*.integration.test.ts'],
          },
        ],
        { cwd: backendDir },
      ),
    ).toThrow(/src\/not-a-test-file\.ts/);
  });

  it('fails naming a missing file', () => {
    expect(() =>
      writeFileList({
        files: ['src/architecture/non-existent-file-for-t087-03.test.ts'],
        cwd: backendDir,
      }),
    ).toThrow(/non-existent-file-for-t087-03\.test\.ts/);
  });

  it('handles win32 paths portably with path.win32 and replaces coverageInclude', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigoa-vfl-win32-'));
    try {
      const nestedDir = path.join(tmpDir, 'src', 'modules', 'auth');
      fs.mkdirSync(nestedDir, { recursive: true });
      const testFile = path.join(nestedDir, 'auth.test.ts');
      fs.writeFileSync(testFile, 'export const ok = true;\n', 'utf8');

      const winRelative = path.win32.join('src', 'modules', 'auth', 'auth.test.ts');
      const winCov = path.win32.join('src', 'modules', 'auth', 'domain', 'user.ts');

      const handle = writeFileList({
        files: [winRelative],
        coverageInclude: [winCov],
        cwd: tmpDir,
      });
      try {
        const raw = JSON.parse(fs.readFileSync(handle.path, 'utf8'));
        expect(raw.files).toEqual(['src/modules/auth/auth.test.ts']);
        expect(raw.coverageInclude).toEqual(['src/modules/auth/domain/user.ts']);

        expect(narrowInclude(['src/**/*.test.ts'], { cwd: tmpDir, env: handle.env })).toEqual([
          'src/modules/auth/auth.test.ts',
        ]);
        expect(
          narrowCoverageInclude(['src/modules/*/domain/**/*.ts'], { cwd: tmpDir, env: handle.env }),
        ).toEqual(['src/modules/auth/domain/user.ts']);
      } finally {
        handle.cleanup();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
