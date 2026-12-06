export const STUDENT_CODE_MIN_LENGTH = 1;
export const STUDENT_CODE_MAX_LENGTH = 20;
export const STUDENT_CODE_PATTERN = /^[A-Z0-9-]+$/;

/**
 * Normalizes a student code by trimming surrounding whitespace and converting to uppercase.
 */
export function normalizeStudentCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Validates that a normalized student code is alphanumeric with hyphens and 1-20 characters long.
 */
export function isValidStudentCode(normalizedCode: string): boolean {
  return (
    normalizedCode.length >= STUDENT_CODE_MIN_LENGTH &&
    normalizedCode.length <= STUDENT_CODE_MAX_LENGTH &&
    STUDENT_CODE_PATTERN.test(normalizedCode)
  );
}
