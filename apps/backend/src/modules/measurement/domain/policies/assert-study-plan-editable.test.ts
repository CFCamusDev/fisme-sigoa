import { describe, expect, it } from 'vitest';
import { StudyPlanNotCurrentError } from '../errors/alignment-errors.js';
import { assertStudyPlanEditable } from './assert-study-plan-editable.js';

describe('assertStudyPlanEditable', () => {
  it('accepts the current plan and rejects a historical one', () => {
    expect(() => assertStudyPlanEditable('plan-1', 'CURRENT')).not.toThrow();
    expect(() => assertStudyPlanEditable('plan-2', 'HISTORICAL')).toThrow(StudyPlanNotCurrentError);
  });
});
