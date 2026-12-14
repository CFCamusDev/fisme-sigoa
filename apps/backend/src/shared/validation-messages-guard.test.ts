import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SHARED_SRC_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/shared/src',
);
const HAND_WRITTEN_MIN_LENGTH_PATTERN = /al menos\s+\$\{[^}]+\}\s+caracteres|\b1\s+caracter\b/i;

describe('shared validation-messages guard (HU-096, T-096-36)', () => {
  it('scans the shared sources for hand written character counts', async () => {
    const entries = await readdir(SHARED_SRC_DIR, { withFileTypes: true });
    const sourceFiles = entries
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.endsWith('.ts') &&
          !entry.name.endsWith('.test.ts') &&
          entry.name !== 'validation-messages.ts',
      )
      .map((entry) => entry.name);

    expect(sourceFiles.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const fileName of sourceFiles) {
      const content = await readFile(path.join(SHARED_SRC_DIR, fileName), 'utf8');
      if (HAND_WRITTEN_MIN_LENGTH_PATTERN.test(content)) {
        offenders.push(fileName);
      }
    }

    expect(offenders).toEqual([]);
  });
});
