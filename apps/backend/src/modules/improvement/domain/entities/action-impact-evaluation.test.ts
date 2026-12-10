import { describe, expect, it } from 'vitest';
import { InvalidActionImpactEvaluationError } from '../errors/improvement-errors.js';
import { ActionImpactEvaluation } from './action-impact-evaluation.js';

const NOW = new Date('2027-07-05T16:00:00.000Z');

describe('ActionImpactEvaluation (HU-067)', () => {
  it('registers an evaluation trimming the assessment', () => {
    const evaluation = ActionImpactEvaluation.register({
      id: 'evaluation-1',
      actionId: 'action-1',
      assessment: '  El indicador mejoró  ',
      createdBy: 'user-2',
      now: NOW,
    });

    expect(evaluation.toProps()).toEqual({
      id: 'evaluation-1',
      actionId: 'action-1',
      assessment: 'El indicador mejoró',
      createdBy: 'user-2',
      createdAt: NOW,
    });
  });

  it('rejects a blank assessment', () => {
    expect(() =>
      ActionImpactEvaluation.register({
        id: 'evaluation-1',
        actionId: 'action-1',
        assessment: '   ',
        createdBy: 'user-2',
        now: NOW,
      }),
    ).toThrow(InvalidActionImpactEvaluationError);
  });
});
