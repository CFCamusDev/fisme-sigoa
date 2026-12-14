import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { characterCount, minLengthHint, minLengthMessage } from './validation-messages.js';

const SHARED_SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const HAND_WRITTEN_MIN_LENGTH_PATTERN = /\$\{[^}]*MIN[^}]*\}\s*caracteres|\b1\s+caracter\b/i;

describe('validation-messages (HU-096, T-096-36)', () => {
  it('uses the singular for 1', () => {
    expect(characterCount(1)).toBe('1 carácter');
  });

  it('uses the plural for 0 and 2 or more', () => {
    expect(characterCount(0)).toBe('0 caracteres');
    expect(characterCount(2)).toBe('2 caracteres');
    expect(characterCount(10)).toBe('10 caracteres');
  });

  it('builds the minimum length message and hint', () => {
    expect(minLengthMessage('El motivo', 1)).toBe('El motivo debe tener al menos 1 carácter');
    expect(minLengthMessage('El motivo', 10)).toBe('El motivo debe tener al menos 10 caracteres');
    expect(minLengthHint(1)).toBe('Mínimo 1 carácter');
    expect(minLengthHint(10)).toBe('Mínimo 10 caracteres');
  });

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
