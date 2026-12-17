import { STATUS_LABELS_ES } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { STATUS } from './status';

describe('status labels parity (HU-096, T-096-50)', () => {
  it('matches the frontend status table', () => {
    const frontendKeys = Object.keys(STATUS).sort();
    const sharedKeys = Object.keys(STATUS_LABELS_ES).sort();

    expect(sharedKeys).toEqual(frontendKeys);

    for (const key of frontendKeys) {
      expect(STATUS_LABELS_ES[key]).toBe(STATUS[key as keyof typeof STATUS].label);
    }
  });
});
