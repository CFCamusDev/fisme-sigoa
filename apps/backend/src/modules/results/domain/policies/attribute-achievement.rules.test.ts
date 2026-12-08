import { describe, expect, it } from 'vitest';
import {
  InvalidAchievementInputError,
  InvalidAchievementWeightsError,
} from '../errors/results-errors.js';
import { calculateAttributeAchievement } from './attribute-achievement.js';

const weights = { direct: 70, indirect: 30 };

describe('calculateAttributeAchievement rules (HU-061, CA2, RS-061)', () => {
  it('uses only the direct achievement and flags the result as incomplete', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 15, evaluated: 20 },
      indirect: null,
      weights,
      target: 70,
    });

    expect(result).toEqual({
      direct: 75,
      indirect: null,
      combined: 75,
      target: 70,
      meetsTarget: true,
      incomplete: true,
    });
  });

  it('uses only the indirect achievement and flags the result as incomplete', () => {
    const result = calculateAttributeAchievement({
      direct: null,
      indirect: { achieved: 5, answered: 10 },
      weights,
      target: 70,
    });

    expect(result).toMatchObject({
      direct: null,
      indirect: 50,
      combined: 50,
      meetsTarget: false,
      incomplete: true,
    });
  });

  it('treats a measurement without evaluated students or answers as missing', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 0, evaluated: 0 },
      indirect: { achieved: 3, answered: 4 },
      weights,
      target: 70,
    });

    expect(result).toMatchObject({ direct: null, indirect: 75, combined: 75, incomplete: true });
  });

  it('returns null when there is no measurement', () => {
    expect(
      calculateAttributeAchievement({ direct: null, indirect: null, weights, target: 70 }),
    ).toBeNull();
    expect(
      calculateAttributeAchievement({
        direct: { achieved: 0, evaluated: 0 },
        indirect: { achieved: 0, answered: 0 },
        weights,
        target: 70,
      }),
    ).toBeNull();
  });

  it('marks meetsTarget when the combined achievement equals the target', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 70, evaluated: 100 },
      indirect: { achieved: 7, answered: 10 },
      weights,
      target: 70,
    });

    expect(result).toMatchObject({ combined: 70, meetsTarget: true });
  });

  it('does not meet the target one hundredth below it', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 6999, evaluated: 10_000 },
      indirect: null,
      weights,
      target: 70,
    });

    expect(result).toMatchObject({ combined: 69.99, meetsTarget: false });
  });

  it('rounds to two decimals without floating point drift', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 1, evaluated: 3 },
      indirect: { achieved: 2, answered: 3 },
      weights: { direct: 50, indirect: 50 },
      target: 50,
    });

    expect(result).toMatchObject({
      direct: 33.33,
      indirect: 66.67,
      combined: 50,
      meetsTarget: true,
    });
  });

  it('applies weights that do not add up to 100 proportionally', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 80, evaluated: 100 },
      indirect: { achieved: 40, answered: 100 },
      weights: { direct: 1, indirect: 1 },
      target: 60,
    });

    expect(result).toMatchObject({ combined: 60, meetsTarget: true });
  });

  it('ignores a zero weight only when both measurements exist', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 80, evaluated: 100 },
      indirect: { achieved: 10, answered: 100 },
      weights: { direct: 100, indirect: 0 },
      target: 70,
    });

    expect(result).toMatchObject({ combined: 80, incomplete: false });
  });

  it('rejects negative, fractional or all-zero weights', () => {
    const base = { direct: { achieved: 1, evaluated: 2 }, indirect: null, target: 70 };

    expect(() =>
      calculateAttributeAchievement({ ...base, weights: { direct: -1, indirect: 101 } }),
    ).toThrow(InvalidAchievementWeightsError);
    expect(() =>
      calculateAttributeAchievement({ ...base, weights: { direct: 70.5, indirect: 29.5 } }),
    ).toThrow(InvalidAchievementWeightsError);
    expect(() =>
      calculateAttributeAchievement({ ...base, weights: { direct: 0, indirect: 0 } }),
    ).toThrow(InvalidAchievementWeightsError);
  });

  it('rejects counts that are negative, fractional or exceed the total', () => {
    expect(() =>
      calculateAttributeAchievement({
        direct: { achieved: 3, evaluated: 2 },
        indirect: null,
        weights,
        target: 70,
      }),
    ).toThrow(InvalidAchievementInputError);
    expect(() =>
      calculateAttributeAchievement({
        direct: null,
        indirect: { achieved: -1, answered: 2 },
        weights,
        target: 70,
      }),
    ).toThrow(InvalidAchievementInputError);
    expect(() =>
      calculateAttributeAchievement({
        direct: { achieved: 1.5, evaluated: 2 },
        indirect: null,
        weights,
        target: 70,
      }),
    ).toThrow(InvalidAchievementInputError);
  });
});
