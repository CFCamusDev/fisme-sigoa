import { describe, expect, it } from 'vitest';
import { InvalidImprovementPlanTransitionError } from '../errors/improvement-errors.js';
import {
  assertImprovementPlanTransition,
  canTransitionImprovementPlan,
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
