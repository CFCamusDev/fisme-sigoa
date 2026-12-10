import { describe, expect, it } from 'vitest';
import { InvalidImprovementActionTransitionError } from '../errors/improvement-errors.js';
import {
  assertImprovementActionTransition,
  canTransitionImprovementAction,
  type ImprovementActionStatus,
} from './improvement-action-transitions.js';

describe('improvement-action-transitions (HU-066, HU-067)', () => {
  it.each([
    ['IDENTIFIED', 'APPROVED', true],
    ['APPROVED', 'IN_PROGRESS', true],
    ['IDENTIFIED', 'IN_PROGRESS', false],
    ['IDENTIFIED', 'IDENTIFIED', false],
    ['APPROVED', 'IDENTIFIED', false],
    ['APPROVED', 'APPROVED', false],
    ['IN_PROGRESS', 'APPROVED', false],
    ['IN_PROGRESS', 'IDENTIFIED', false],
    ['IN_PROGRESS', 'IN_PROGRESS', false],
    ['IN_PROGRESS', 'IMPLEMENTED', true],
    ['IMPLEMENTED', 'EVALUATED', true],
    ['IN_PROGRESS', 'EVALUATED', false],
    ['APPROVED', 'IMPLEMENTED', false],
    ['IDENTIFIED', 'EVALUATED', false],
    ['IMPLEMENTED', 'IN_PROGRESS', false],
    ['IMPLEMENTED', 'IMPLEMENTED', false],
    ['EVALUATED', 'IMPLEMENTED', false],
    ['EVALUATED', 'EVALUATED', false],
  ] as const satisfies readonly [ImprovementActionStatus, ImprovementActionStatus, boolean][])(
    'evaluates %s -> %s as %s',
    (from, to, expected) => {
      expect(canTransitionImprovementAction(from, to)).toBe(expected);
      if (expected) {
        expect(() => assertImprovementActionTransition(from, to)).not.toThrow();
      } else {
        expect(() => assertImprovementActionTransition(from, to)).toThrow(
          InvalidImprovementActionTransitionError,
        );
      }
    },
  );

  it('allows approved to in progress', () => {
    expect(canTransitionImprovementAction('APPROVED', 'IN_PROGRESS')).toBe(true);
  });

  it('allows in progress to implemented', () => {
    expect(canTransitionImprovementAction('IN_PROGRESS', 'IMPLEMENTED')).toBe(true);
  });

  it('allows implemented to evaluated', () => {
    expect(canTransitionImprovementAction('IMPLEMENTED', 'EVALUATED')).toBe(true);
  });

  it('has no transition out of evaluated', () => {
    for (const to of [
      'IDENTIFIED',
      'APPROVED',
      'IN_PROGRESS',
      'IMPLEMENTED',
      'EVALUATED',
    ] as const) {
      expect(canTransitionImprovementAction('EVALUATED', to)).toBe(false);
    }
  });
});
