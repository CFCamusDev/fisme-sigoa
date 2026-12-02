import { SURVEY_QUESTION_TEXT_MAX_LENGTH } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import type { PublicSurveyContent } from '../ports/public-survey-reader.js';
import { validateSurveyAnswers } from './survey-answers-validation.js';

function makeSurveyContent(): PublicSurveyContent {
  return {
    title: 'Encuesta de validación',
    sections: [
      {
        id: 'sec-resp',
        kind: 'RESPONDENT',
        title: 'Datos',
        questions: [
          {
            id: 'q-name',
            type: 'RESPONDENT_NAME',
            text: 'Nombre',
            required: true,
            scale: null,
          },
          {
            id: 'q-decl',
            type: 'DECLARATION',
            text: 'Declaración',
            required: true,
            scale: null,
          },
        ],
      },
      {
        id: 'sec-oe',
        kind: 'PROCESS',
        title: 'Objetivos Educacionales',
        questions: [
          {
            id: 'q-oe1',
            type: 'OE',
            text: 'Evalúe OEP1',
            required: true,
            scale: {
              levels: [
                { id: 'lvl-1', label: 'Bajo', value: 1 },
                { id: 'lvl-4', label: 'Alto', value: 4 },
              ],
            },
          },
          {
            id: 'q-ag1',
            type: 'AG',
            text: 'Evalúe AG1 (opcional)',
            required: false,
            scale: {
              levels: [{ id: 'lvl-ag-1', label: 'Logrado', value: 3 }],
            },
          },
        ],
      },
      {
        id: 'sec-open',
        kind: 'OPEN',
        title: 'Comentarios',
        questions: [
          {
            id: 'q-open',
            type: 'OPEN',
            text: 'Sugerencias',
            required: false,
            scale: null,
          },
        ],
      },
    ],
  };
}

describe('survey answers validation policy (HU-038, T-038-08)', () => {
  it('accepts incomplete-but-valid payload with only required questions and no open answers', () => {
    const items = validateSurveyAnswers({
      declarationAccepted: true,
      content: makeSurveyContent(),
      answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
    });

    expect(items).toEqual([
      {
        questionId: 'q-oe1',
        scaleLevelId: 'lvl-4',
        value: 4,
        openText: null,
      },
    ]);
  });

  it('includes optional open text and optional scale answers when provided', () => {
    const items = validateSurveyAnswers({
      declarationAccepted: true,
      content: makeSurveyContent(),
      answers: [
        { questionId: 'q-oe1', scaleLevelId: 'lvl-1' },
        { questionId: 'q-ag1', scaleLevelId: 'lvl-ag-1' },
        { questionId: 'q-open', text: '  Buen desempeño de egresados  ' },
      ],
    });

    expect(items).toEqual([
      { questionId: 'q-oe1', scaleLevelId: 'lvl-1', value: 1, openText: null },
      { questionId: 'q-ag1', scaleLevelId: 'lvl-ag-1', value: 3, openText: null },
      {
        questionId: 'q-open',
        scaleLevelId: null,
        value: null,
        openText: 'Buen desempeño de egresados',
      },
    ]);
  });

  it('rejects unaccepted declaration, missing required question, or RESPONDENT_*/DECLARATION as items', () => {
    const content = makeSurveyContent();

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: false,
        content,
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-1' }],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: true,
        content,
        answers: [],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: true,
        content,
        answers: [
          { questionId: 'q-oe1', scaleLevelId: 'lvl-1' },
          { questionId: 'q-name', text: 'Lucía' },
        ],
      }),
    ).toThrow(ValidationError);
  });

  it('rejects out-of-bounds text (> 2000), scale level from another scale, unknown or repeated questions', () => {
    const content = makeSurveyContent();

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: true,
        content,
        answers: [
          { questionId: 'q-oe1', scaleLevelId: 'lvl-1' },
          { questionId: 'q-open', text: 'a'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH + 1) },
        ],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: true,
        content,
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-ag-1' }],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: true,
        content,
        answers: [
          { questionId: 'q-oe1', scaleLevelId: 'lvl-1' },
          { questionId: 'q-oe1', scaleLevelId: 'lvl-4' },
        ],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateSurveyAnswers({
        declarationAccepted: true,
        content,
        answers: [
          { questionId: 'q-oe1', scaleLevelId: 'lvl-1' },
          { questionId: 'q-unknown', text: 'x' },
        ],
      }),
    ).toThrow(ValidationError);
  });
});
