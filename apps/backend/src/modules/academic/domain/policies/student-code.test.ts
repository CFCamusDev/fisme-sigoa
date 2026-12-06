import { describe, expect, it } from 'vitest';
import { isValidStudentCode, normalizeStudentCode } from './student-code.js';

describe('student-code', () => {
  it('normalizes the code to trimmed uppercase', () => {
    expect(normalizeStudentCode('  tst-0001  ')).toBe('TST-0001');
    expect(normalizeStudentCode('202410023')).toBe('202410023');
  });

  it('accepts valid alphanumeric codes with hyphens up to 20 characters', () => {
    expect(isValidStudentCode('A')).toBe(true);
    expect(isValidStudentCode('TST-0001')).toBe(true);
    expect(isValidStudentCode('12345678901234567890')).toBe(true);
  });

  it('rejects empty codes, codes exceeding 20 characters, and invalid characters', () => {
    expect(isValidStudentCode('')).toBe(false);
    expect(isValidStudentCode('123456789012345678901')).toBe(false);
    expect(isValidStudentCode('TST 001')).toBe(false);
    expect(isValidStudentCode('TST_001')).toBe(false);
  });
});
