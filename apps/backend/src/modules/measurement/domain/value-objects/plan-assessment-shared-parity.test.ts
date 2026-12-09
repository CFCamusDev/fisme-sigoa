import {
  PLAN_ASSESSMENT_MAX_DIRECT_COURSES,
  PLAN_ASSESSMENT_MAX_ITEMS_PER_ATTRIBUTE,
  PLAN_ASSESSMENT_TEXT_MAX_LENGTH as SHARED_TEXT_MAX_LENGTH,
} from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import {
  MAX_DIRECT_COURSES,
  MAX_ITEMS_PER_ATTRIBUTE,
  PLAN_ASSESSMENT_TEXT_MAX_LENGTH,
} from '../policies/plan-assessment-item-changes.js';

describe('plan-assessments shared parity', () => {
  it('keeps the same limits as the domain', () => {
    expect(SHARED_TEXT_MAX_LENGTH).toBe(PLAN_ASSESSMENT_TEXT_MAX_LENGTH);
    expect(PLAN_ASSESSMENT_MAX_ITEMS_PER_ATTRIBUTE).toBe(MAX_ITEMS_PER_ATTRIBUTE);
    expect(PLAN_ASSESSMENT_MAX_DIRECT_COURSES).toBe(MAX_DIRECT_COURSES);
  });
});
