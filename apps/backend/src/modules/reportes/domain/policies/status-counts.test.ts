import { describe, expect, it } from 'vitest';
import { participationPercentage } from './participation.js';
import { showsOwnCourses, showsProgramSections } from './dashboard-scope.js';
import { COURSE_MEASUREMENT_STATUS_ORDER, completeStatusCounts } from './status-counts.js';

describe('dashboard policies (HU-069)', () => {
  it('fills every status in a fixed order with zero for the missing ones', () => {
    expect(
      completeStatusCounts(COURSE_MEASUREMENT_STATUS_ORDER, [{ status: 'SENT', count: 3 }]),
    ).toEqual([
      { status: 'IN_PROGRESS', count: 0 },
      { status: 'SENT', count: 3 },
      { status: 'REVIEWED', count: 0 },
    ]);
  });

  it('computes the participation percentage with one decimal and no division by zero', () => {
    expect(participationPercentage(0, 0)).toBe(0);
    expect(participationPercentage(3, 1)).toBe(33.3);
    expect(participationPercentage(10, 12)).toBe(100);
  });

  it('shows program sections only to the global scope and own courses only to the own scope', () => {
    expect(showsProgramSections('GLOBAL')).toBe(true);
    expect(showsProgramSections('OWN')).toBe(false);
    expect(showsOwnCourses('OWN')).toBe(true);
    expect(showsOwnCourses('GLOBAL')).toBe(false);
  });
});
