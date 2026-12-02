import { describe, expect, it } from 'vitest';
import { SurveyInvalidTransitionError } from '../errors/survey-invalid-transition-error.js';
import { SurveyLowParticipationError } from '../errors/survey-low-participation-error.js';
import { SurveyNotEditableError } from '../errors/survey-not-editable-error.js';
import {
  assertCloseConfirmed,
  assertSurveyEditable,
  assertSurveyTransition,
} from './survey-state-machine.js';

describe('survey state machine (T-035-10, CA1)', () => {
  it('allows DRAFT to PUBLISHED and rejects any edit afterwards', () => {
    expect(() => assertSurveyTransition('DRAFT', 'PUBLISHED')).not.toThrow();
    expect(() => assertSurveyEditable('DRAFT')).not.toThrow();
    expect(() => assertSurveyEditable('PUBLISHED')).toThrow(SurveyNotEditableError);
  });

  it('allows PUBLISHED to CLOSED', () => {
    expect(() => assertSurveyTransition('PUBLISHED', 'CLOSED')).not.toThrow();
  });

  it.each([
    ['DRAFT', 'CLOSED'],
    ['DRAFT', 'DRAFT'],
    ['PUBLISHED', 'DRAFT'],
    ['PUBLISHED', 'PUBLISHED'],
    ['CLOSED', 'DRAFT'],
    ['CLOSED', 'PUBLISHED'],
    ['CLOSED', 'CLOSED'],
  ] as const)('rejects invalid transition %s -> %s', (from, to) => {
    expect(() => assertSurveyTransition(from, to)).toThrow(SurveyInvalidTransitionError);
  });

  it('rejects edits in PUBLISHED and CLOSED states', () => {
    expect(() => assertSurveyEditable('PUBLISHED')).toThrow(SurveyNotEditableError);
    expect(() => assertSurveyEditable('CLOSED')).toThrow(SurveyNotEditableError);
  });

  it('requires a reason when answered is below minParticipation', () => {
    let captured: SurveyLowParticipationError | null = null;
    try {
      assertCloseConfirmed({ answered: 2, minParticipation: 3 });
    } catch (error) {
      captured = error as SurveyLowParticipationError;
    }

    expect(captured).toBeInstanceOf(SurveyLowParticipationError);
    expect(captured?.httpStatus).toBe(409);
    expect(captured?.details).toEqual([
      {
        field: 'reason',
        message: expect.stringContaining('participación mínima es 3'),
      },
    ]);

    expect(() => assertCloseConfirmed({ answered: 2, minParticipation: 3, reason: '   ' })).toThrow(
      SurveyLowParticipationError,
    );
  });

  it('accepts close when reason is provided or participation meets/exceeds minimum', () => {
    expect(() =>
      assertCloseConfirmed({
        answered: 2,
        minParticipation: 3,
        reason: 'Cierre por fin de periodo',
      }),
    ).not.toThrow();
    expect(() => assertCloseConfirmed({ answered: 3, minParticipation: 3 })).not.toThrow();
    expect(() => assertCloseConfirmed({ answered: 5, minParticipation: 3 })).not.toThrow();
  });
});
