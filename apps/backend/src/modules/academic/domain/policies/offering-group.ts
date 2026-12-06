/**
 * Normalizes a course offering group by trimming whitespace and uppercasing.
 * Defaults to 'A' when omitted or blank.
 */
export function normalizeOfferingGroup(raw?: string): string {
  const trimmed = raw?.trim().toUpperCase() ?? '';
  return trimmed.length > 0 ? trimmed : 'A';
}
