import { describe, expect, it } from 'vitest';
import { AUDIT_ENTITY_TYPES, AUDIT_ENTITY_TYPE_LABELS } from './audit-entity-types.js';

describe('audit-entity-types (HU-096, T-096-44)', () => {
  it('exposes a spanish label for every entity type', () => {
    expect(AUDIT_ENTITY_TYPES.length).toBeGreaterThanOrEqual(50);

    for (const type of AUDIT_ENTITY_TYPES) {
      const label = AUDIT_ENTITY_TYPE_LABELS[type];
      expect(typeof label).toBe('string');
      expect(label.trim().length).toBeGreaterThan(0);
    }
  });
});
