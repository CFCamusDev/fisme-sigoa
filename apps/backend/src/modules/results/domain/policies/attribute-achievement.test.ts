import { describe, expect, it } from 'vitest';
import { calculateAttributeAchievement } from './attribute-achievement.js';

describe('calculateAttributeAchievement (HU-061, CA1)', () => {
  it('combines 80 percent direct and 60 percent indirect with weights 70/30 into 74 percent', () => {
    const result = calculateAttributeAchievement({
      direct: { achieved: 80, evaluated: 100 },
      indirect: { achieved: 6, answered: 10 },
      weights: { direct: 70, indirect: 30 },
      target: 70,
    });

    expect(result).toEqual({
      direct: 80,
      indirect: 60,
      combined: 74,
      target: 70,
      meetsTarget: true,
      incomplete: false,
    });
  });
});
