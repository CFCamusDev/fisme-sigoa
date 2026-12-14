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
    ['IN_FOLLOW_UP', 'CLOSED', true],
    ['DRAFT', 'CLOSED', false],
    ['PENDING_APPROVAL', 'CLOSED', false],
    ['APPROVED', 'CLOSED', false],
    ['CLOSED', 'DRAFT', false],
    ['CLOSED', 'PENDING_APPROVAL', false],
    ['CLOSED', 'APPROVED', false],
    ['CLOSED', 'IN_FOLLOW_UP', false],
    ['CLOSED', 'CLOSED', false],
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

  it.each(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'CLOSED'] as const)(
    'is false for a %s plan even if its actions are evaluated',
    (status) => {
      expect(isImprovementPlanClosable(status, ['EVALUATED'])).toBe(false);
    },
  );

  it('allows IN_FOLLOW_UP to CLOSED only', () => {
    expect(canTransitionImprovementPlan('IN_FOLLOW_UP', 'CLOSED')).toBe(true);
    expect(canTransitionImprovementPlan('APPROVED', 'CLOSED')).toBe(false);
    expect(canTransitionImprovementPlan('DRAFT', 'CLOSED')).toBe(false);
  });

  it('treats CLOSED as terminal', () => {
    for (const target of [
      'DRAFT',
      'PENDING_APPROVAL',
      'APPROVED',
      'IN_FOLLOW_UP',
      'CLOSED',
    ] as const) {
      expect(canTransitionImprovementPlan('CLOSED', target)).toBe(false);
    }
  });
});
