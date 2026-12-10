import { describe, expect, it } from 'vitest';
import { InvalidImprovementPlanTransitionError } from '../errors/improvement-errors.js';
import {
  assertImprovementPlanTransition,
  canTransitionImprovementPlan,
  isImprovementPlanClosable,
  type ImprovementPlanStatus,
} from './improvement-plan-transitions.js';

describe('improvement-plan-transitions (HU-065)', () => {
  it.each([
    ['DRAFT', 'PENDING_APPROVAL', true],
    ['PENDING_APPROVAL', 'APPROVED', true],
    ['DRAFT', 'APPROVED', false],
    ['DRAFT', 'DRAFT', false],
    ['PENDING_APPROVAL', 'DRAFT', false],
    ['PENDING_APPROVAL', 'PENDING_APPROVAL', false],
    ['APPROVED', 'DRAFT', false],
    ['APPROVED', 'PENDING_APPROVAL', false],
    ['APPROVED', 'APPROVED', false],
    ['APPROVED', 'IN_FOLLOW_UP', true],
    ['DRAFT', 'IN_FOLLOW_UP', false],
    ['PENDING_APPROVAL', 'IN_FOLLOW_UP', false],
    ['IN_FOLLOW_UP', 'APPROVED', false],
    ['IN_FOLLOW_UP', 'IN_FOLLOW_UP', false],
  ] as const satisfies readonly [ImprovementPlanStatus, ImprovementPlanStatus, boolean][])(
    'evaluates %s -> %s as %s',
    (from, to, expected) => {
      expect(canTransitionImprovementPlan(from, to)).toBe(expected);
      if (expected) {
        expect(() => assertImprovementPlanTransition(from, to)).not.toThrow();
      } else {
        expect(() => assertImprovementPlanTransition(from, to)).toThrow(
          InvalidImprovementPlanTransitionError,
        );
      }
    },
  );
});

describe('isImprovementPlanClosable (HU-067, CA3)', () => {
  it('is true for a plan in follow-up with every action evaluated', () => {
    expect(isImprovementPlanClosable('IN_FOLLOW_UP', ['EVALUATED', 'EVALUATED'])).toBe(true);
  });

  it('is false while an action is not evaluated yet', () => {
    expect(isImprovementPlanClosable('IN_FOLLOW_UP', ['EVALUATED', 'IMPLEMENTED'])).toBe(false);
  });

  it('is false for a plan without actions', () => {
    expect(isImprovementPlanClosable('IN_FOLLOW_UP', [])).toBe(false);
  });

  it.each(['DRAFT', 'PENDING_APPROVAL', 'APPROVED'] as const)(
    'is false for a %s plan even if its actions are evaluated',
    (status) => {
      expect(isImprovementPlanClosable(status, ['EVALUATED'])).toBe(false);
    },
  );
});
