import { describe, expect, it } from 'vitest';
import { buildParticipationProgress } from './participation-progress.js';

describe('buildParticipationProgress (HU-039, T-039-07)', () => {
  it('computes the remaining answers below the minimum', () => {
    expect(buildParticipationProgress({ answered: 1, minRequired: 3 })).toEqual({
      remainingToMinimum: 2,
      minimumReached: false,
    });
  });

  it('never returns a negative remainder once the minimum is exceeded', () => {
    expect(buildParticipationProgress({ answered: 5, minRequired: 3 })).toEqual({
      remainingToMinimum: 0,
      minimumReached: true,
    });
  });

  it('reaches the minimum exactly at the threshold', () => {
    expect(buildParticipationProgress({ answered: 3, minRequired: 3 }).minimumReached).toBe(true);
  });
});
