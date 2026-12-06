import { describe, expect, it } from 'vitest';
import { CourseCodeAlreadyExistsError } from '../errors/course-code-already-exists-error.js';
import { assertUniqueCourseCode, normalizeCourseCode } from './course-code.js';

describe('course-code', () => {
  it('normalizes the code to trimmed uppercase', () => {
    expect(normalizeCourseCode('  si-101  ')).toBe('SI-101');
    expect(normalizeCourseCode('mat204')).toBe('MAT204');
  });

  it('accepts a new code', () => {
    expect(() =>
      assertUniqueCourseCode({
        code: 'SI-102',
        existingCodes: ['SI-101', 'MAT-101'],
      }),
    ).not.toThrow();
  });

  it('rejects a repeated code in the same plan', () => {
    expect(() =>
      assertUniqueCourseCode({
        code: 'SI-101',
        existingCodes: ['SI-101', 'MAT-101'],
      }),
    ).toThrow(CourseCodeAlreadyExistsError);
  });

  it('rejects a repeated code ignoring case', () => {
    expect(() =>
      assertUniqueCourseCode({
        code: ' si-101 ',
        existingCodes: ['SI-101'],
      }),
    ).toThrowError(new CourseCodeAlreadyExistsError('SI-101'));
  });
});
