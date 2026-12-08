import { describe, expect, it } from 'vitest';
import { InvalidAchievementInputError } from '../errors/results-errors.js';
import { evaluateTargetCompliance } from './target-compliance.js';

describe('evaluateTargetCompliance (HU-062, CA1)', () => {
  it('reports a 5 point shortfall for 65 percent against a 70 percent target', () => {
    expect(evaluateTargetCompliance({ combined: 65, target: 70 })).toEqual({
      meetsTarget: false,
      shortfall: 5,
    });
  });

  it('meets the target when the combined equals it', () => {
    expect(evaluateTargetCompliance({ combined: 70, target: 70 })).toEqual({
      meetsTarget: true,
      shortfall: 0,
    });
  });

  it('reports no shortfall above the target', () => {
    expect(evaluateTargetCompliance({ combined: 92.5, target: 70 })).toEqual({
      meetsTarget: true,
      shortfall: 0,
    });
  });

  it('keeps decimals exact with hundredths', () => {
    expect(evaluateTargetCompliance({ combined: 69.99, target: 70 })).toEqual({
      meetsTarget: false,
      shortfall: 0.01,
    });
    expect(evaluateTargetCompliance({ combined: 70.01, target: 70 }).meetsTarget).toBe(true);
  });

  it.each([
    { combined: -1, target: 70 },
    { combined: 101, target: 70 },
    { combined: Number.NaN, target: 70 },
    { combined: 65, target: 120 },
    { combined: 65, target: -5 },
  ])('rejects values out of range %j', (input) => {
    expect(() => evaluateTargetCompliance(input)).toThrow(InvalidAchievementInputError);
  });
});
