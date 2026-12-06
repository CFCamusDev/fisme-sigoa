import { describe, expect, it } from 'vitest';

import { normalizeOfferingGroup } from './offering-group.js';

describe('normalizeOfferingGroup', () => {
  it('defaults to A when undefined or blank', () => {
    expect(normalizeOfferingGroup(undefined)).toBe('A');
    expect(normalizeOfferingGroup('')).toBe('A');
    expect(normalizeOfferingGroup('   ')).toBe('A');
  });

  it('trims whitespace and converts to uppercase', () => {
    expect(normalizeOfferingGroup(' b ')).toBe('B');
    expect(normalizeOfferingGroup('g1')).toBe('G1');
    expect(normalizeOfferingGroup('  unica  ')).toBe('UNICA');
  });
});
