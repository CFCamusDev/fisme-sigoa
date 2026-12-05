import { describe, expect, it } from 'vitest';
import { SurveyNotPublishableError } from '../errors/survey-not-publishable-error.js';
import { assertSurveyPublishable } from './survey-publication-readiness.js';

describe('assertSurveyPublishable (T-034-23, CA4)', () => {
  it('rejects a closed question without scale', () => {
    expect(() =>
      assertSurveyPublishable([
        { id: 'q-1', type: 'OE', scaleId: 'scale-1' },
        { id: 'q-2', type: 'AG', scaleId: null },
      ]),
    ).toThrow(SurveyNotPublishableError);
  });

  it('rejects a survey without questions', () => {
    expect(() => assertSurveyPublishable([])).toThrow(SurveyNotPublishableError);
  });

  it('accepts open and respondent questions without scale', () => {
    expect(() =>
      assertSurveyPublishable([
        { id: 'q-resp', type: 'RESPONDENT_NAME', scaleId: null },
        { id: 'q-decl', type: 'DECLARATION', scaleId: null },
        { id: 'q-oe', type: 'OE', scaleId: 'scale-1' },
        { id: 'q-open', type: 'OPEN', scaleId: null },
      ]),
    ).not.toThrow();
  });

  it('lists the questions without scale in the error', () => {
    let captured: SurveyNotPublishableError | null = null;
    try {
      assertSurveyPublishable([
        { id: 'q-oe-missing', type: 'OE', scaleId: null },
        { id: 'q-ag-ok', type: 'AG', scaleId: 'scale-1' },
        { id: 'q-ag-missing', type: 'AG', scaleId: null },
      ]);
    } catch (error) {
      captured = error as SurveyNotPublishableError;
    }

    expect(captured).toBeInstanceOf(SurveyNotPublishableError);
    expect(captured?.missingScaleQuestionIds).toEqual(['q-oe-missing', 'q-ag-missing']);
  });
});
