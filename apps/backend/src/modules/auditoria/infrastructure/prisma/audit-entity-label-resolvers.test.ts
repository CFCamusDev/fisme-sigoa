import { AUDIT_ENTITY_TYPES } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { AUDIT_ENTITY_LABEL_RESOLVERS } from './audit-entity-label-resolvers.js';

describe('AUDIT_ENTITY_LABEL_RESOLVERS (HU-096, T-096-45)', () => {
  it('has a resolver for every audit entity type', () => {
    const resolverKeys = Object.keys(AUDIT_ENTITY_LABEL_RESOLVERS).sort();
    const sharedKeys = [...AUDIT_ENTITY_TYPES].sort();

    expect(resolverKeys).toEqual(sharedKeys);

    for (const key of AUDIT_ENTITY_TYPES) {
      expect(typeof AUDIT_ENTITY_LABEL_RESOLVERS[key]).toBe('function');
    }
  });
});
