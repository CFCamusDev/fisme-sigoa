import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_MILESTONE_KEYS,
  onboardingMilestoneSchema,
  onboardingProgressResponseSchema,
} from './onboarding-progress.js';

describe('onboardingProgressResponseSchema', () => {
  it('accepts a milestone with and without count', () => {
    const parsed = onboardingProgressResponseSchema.parse({
      milestones: [
        { key: 'SEMESTER_CURRENT', done: true },
        { key: 'INSTRUMENTS_PENDING', done: false, count: 3 },
      ],
    });
    expect(parsed.milestones).toHaveLength(2);
    expect(parsed.milestones[1]?.count).toBe(3);
  });

  it('accepts an empty milestone list', () => {
    expect(onboardingProgressResponseSchema.parse({ milestones: [] }).milestones).toEqual([]);
  });

  it('rejects unknown fields at both levels', () => {
    expect(onboardingProgressResponseSchema.safeParse({ milestones: [], extra: 1 }).success).toBe(
      false,
    );
    expect(
      onboardingMilestoneSchema.safeParse({ key: 'SEMESTER_CURRENT', done: true, name: 'x' })
        .success,
    ).toBe(false);
  });

  it('rejects unknown keys, negative or fractional counts and too many milestones', () => {
    expect(onboardingMilestoneSchema.safeParse({ key: 'OTHER', done: true }).success).toBe(false);
    expect(
      onboardingMilestoneSchema.safeParse({ key: 'MY_OFFERING', done: false, count: -1 }).success,
    ).toBe(false);
    expect(
      onboardingMilestoneSchema.safeParse({ key: 'MY_OFFERING', done: false, count: 1.5 }).success,
    ).toBe(false);
    const tooMany = Array.from({ length: ONBOARDING_MILESTONE_KEYS.length + 1 }, () => ({
      key: 'MY_OFFERING',
      done: true,
    }));
    expect(onboardingProgressResponseSchema.safeParse({ milestones: tooMany }).success).toBe(false);
  });

  it('declares one key per milestone of the five profiles', () => {
    expect(new Set(ONBOARDING_MILESTONE_KEYS).size).toBe(24);
  });
});
