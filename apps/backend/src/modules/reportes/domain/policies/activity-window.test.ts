import { describe, expect, it } from 'vitest';
import { buildActivityWindow, classifyActivity } from './activity-window.js';

describe('activity window (HU-069)', () => {
  const window = buildActivityWindow('2026-12-10', 14);

  it('computes the last day of the upcoming window across a month change', () => {
    expect(window).toEqual({ today: '2026-12-10', until: '2026-12-24' });
    expect(buildActivityWindow('2026-12-28', 7).until).toBe('2027-01-04');
  });

  it('rejects an invalid date or horizon', () => {
    expect(() => buildActivityWindow('10/12/2026', 14)).toThrow(RangeError);
    expect(() => buildActivityWindow('2026-13-40', 14)).toThrow(RangeError);
    expect(() => buildActivityWindow('2026-12-10', 0)).toThrow(RangeError);
  });

  it.each([
    ['2026-12-09', 'OVERDUE'],
    ['2026-12-10', 'UPCOMING'],
    ['2026-12-24', 'UPCOMING'],
    ['2026-12-25', null],
    [null, null],
  ] as const)('classifies an end date of %s as %s', (endDate, expected) => {
    expect(classifyActivity(endDate, window)).toBe(expected);
  });
});
