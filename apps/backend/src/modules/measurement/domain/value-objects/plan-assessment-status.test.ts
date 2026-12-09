import { describe, expect, it } from 'vitest';
import {
  PlanAssessmentAlreadyApprovedError,
  PlanAssessmentExecutionFrozenError,
  PlanAssessmentNotEditableError,
} from '../errors/plan-assessment-errors.js';
import {
  assertPlanAssessmentApprovable,
  assertPlanAssessmentEditable,
  assertPlanAssessmentExecutionEditable,
  canTransition,
} from './plan-assessment-status.js';

describe('plan-assessment-status', () => {
  it('allows editing only in draft', () => {
    expect(() => assertPlanAssessmentEditable('DRAFT')).not.toThrow();
    expect(() => assertPlanAssessmentEditable('APPROVED')).toThrow(PlanAssessmentNotEditableError);
    expect(() => assertPlanAssessmentEditable('CLOSED')).toThrow(PlanAssessmentNotEditableError);
  });

  it('allows only draft to approved and approved to closed', () => {
    expect(canTransition('DRAFT', 'APPROVED')).toBe(true);
    expect(canTransition('APPROVED', 'CLOSED')).toBe(true);

    expect(canTransition('DRAFT', 'CLOSED')).toBe(false);
    expect(canTransition('DRAFT', 'DRAFT')).toBe(false);
    expect(canTransition('APPROVED', 'DRAFT')).toBe(false);
    expect(canTransition('APPROVED', 'APPROVED')).toBe(false);
    expect(canTransition('CLOSED', 'DRAFT')).toBe(false);
    expect(canTransition('CLOSED', 'APPROVED')).toBe(false);
    expect(canTransition('CLOSED', 'CLOSED')).toBe(false);
  });

  it('refuses to approve twice', () => {
    expect(() => assertPlanAssessmentApprovable('DRAFT')).not.toThrow();
    expect(() => assertPlanAssessmentApprovable('APPROVED')).toThrow(
      PlanAssessmentAlreadyApprovedError,
    );
    expect(() => assertPlanAssessmentApprovable('CLOSED')).toThrow(
      PlanAssessmentAlreadyApprovedError,
    );
  });

  it('rejects frozen process executions', () => {
    expect(() => assertPlanAssessmentExecutionEditable('exec-1', 'PLANNED')).not.toThrow();
    expect(() => assertPlanAssessmentExecutionEditable('exec-1', 'IN_PROGRESS')).not.toThrow();
    expect(() => assertPlanAssessmentExecutionEditable('exec-1', 'CLOSED')).toThrow(
      PlanAssessmentExecutionFrozenError,
    );
    expect(() => assertPlanAssessmentExecutionEditable('exec-1', 'VOIDED')).toThrow(
      PlanAssessmentExecutionFrozenError,
    );
  });
});
