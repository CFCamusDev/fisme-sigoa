import { CourseCodeAlreadyExistsError } from '../errors/course-code-already-exists-error.js';

/**
 * Normalizes a course code by trimming surrounding whitespace and converting to uppercase.
 */
export function normalizeCourseCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Ensures that a course code is not already registered in the same study plan.
 */
export function assertUniqueCourseCode(input: {
  code: string;
  existingCodes: readonly string[];
}): void {
  const normalizedCode = normalizeCourseCode(input.code);
  const existingSet = new Set(input.existingCodes.map(normalizeCourseCode));

  if (existingSet.has(normalizedCode)) {
    throw new CourseCodeAlreadyExistsError(normalizedCode);
  }
}
