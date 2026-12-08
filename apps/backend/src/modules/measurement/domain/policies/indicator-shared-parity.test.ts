import { INDICATOR_DEFAULT_COUNT, INDICATOR_MAX_COUNT, INDICATOR_MIN_COUNT } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { INDICATOR_LIMITS } from './indicator-mapping.js';

describe('indicators shared parity (HU-056, T-056-07)', () => {
  it('keeps the shared limits equal to the domain limits', () => {
    expect(INDICATOR_MIN_COUNT).toBe(INDICATOR_LIMITS.minIndicators);
    expect(INDICATOR_MAX_COUNT).toBe(INDICATOR_LIMITS.maxIndicators);
    expect(INDICATOR_DEFAULT_COUNT).toBe(INDICATOR_LIMITS.defaultIndicatorCount);
  });
});
