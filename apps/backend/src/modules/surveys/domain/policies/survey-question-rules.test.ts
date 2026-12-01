import { SURVEY_QUESTION_TEXT_MAX_LENGTH } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import type { SurveyQuestion } from '../entities/survey-question.js';
import { InvalidSurveyDataError } from '../errors/invalid-survey-data-error.js';
import { SurveyScaleNotFoundError } from '../errors/survey-scale-not-found-error.js';
import { applyQuestionChanges } from './survey-question-rules.js';

describe('applyQuestionChanges (T-034-26)', () => {
  const NOW = new Date('2026-12-01T10:00:00.000Z');

  const baseAgQuestion: SurveyQuestion = {
    id: 'q-ag',
    sectionId: 'sec-1',
    type: 'AG',
    educationalObjectiveId: null,
    graduateAttributeId: 'ag-1',
    text: 'Texto original',
    scaleId: 'scale-1',
    required: true,
    order: 1,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  it('trims valid text and detects no changes when values match', () => {
    const unchanged = applyQuestionChanges(baseAgQuestion, { text: '  Texto original  ' }, true);
    expect(unchanged.hasChanges).toBe(false);

    const changed = applyQuestionChanges(baseAgQuestion, { text: '  Texto nuevo  ' }, true);
    expect(changed.hasChanges).toBe(true);
    expect(changed.changes).toEqual({ text: 'Texto nuevo' });
  });

  it('rejects empty text and text exceeding 2000 characters', () => {
    expect(() => applyQuestionChanges(baseAgQuestion, { text: '   ' }, true)).toThrow(
      InvalidSurveyDataError,
    );
    expect(() =>
      applyQuestionChanges(
        baseAgQuestion,
        { text: 'x'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH + 1) },
        true,
      ),
    ).toThrow(InvalidSurveyDataError);
  });

  it('rejects non-existent scale and scale on open question', () => {
    expect(() => applyQuestionChanges(baseAgQuestion, { scaleId: 'missing-scale' }, false)).toThrow(
      SurveyScaleNotFoundError,
    );

    const openQuestion: SurveyQuestion = {
      ...baseAgQuestion,
      id: 'q-open',
      type: 'OPEN',
      graduateAttributeId: null,
      scaleId: null,
      required: false,
    };
    expect(() => applyQuestionChanges(openQuestion, { scaleId: 'scale-1' }, true)).toThrow(
      InvalidSurveyDataError,
    );
  });

  it('rejects making respondent data or declaration optional', () => {
    const dniQuestion: SurveyQuestion = {
      ...baseAgQuestion,
      id: 'q-dni',
      type: 'RESPONDENT_DNI',
      graduateAttributeId: null,
      scaleId: null,
    };
    expect(() => applyQuestionChanges(dniQuestion, { required: false }, false)).toThrow(
      InvalidSurveyDataError,
    );
  });
});
