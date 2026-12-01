import { describe, expect, it } from 'vitest';
import { surveyQuestionTypes } from './entities/survey-question.js';
import { surveySectionKinds } from './entities/survey-section.js';
import { surveyStatuses } from './entities/survey.js';
import {
  DuplicateSurveyTitleError,
  SurveyNotFoundError,
  SurveyQuestionNotFoundError,
} from './errors/index.js';

describe('surveys domain entities and errors (HU-034)', () => {
  it('exposes the expected status, section kind and question type constants', () => {
    expect(surveyStatuses).toEqual(['DRAFT', 'PUBLISHED', 'CLOSED']);
    expect(surveySectionKinds).toEqual(['RESPONDENT', 'PROCESS', 'OPEN']);
    expect(surveyQuestionTypes).toEqual([
      'RESPONDENT_NAME',
      'RESPONDENT_DNI',
      'RESPONDENT_POSITION',
      'DECLARATION',
      'OE',
      'AG',
      'OPEN',
    ]);
  });

  it('builds typed domain errors with expected status codes and messages', () => {
    const duplicate = new DuplicateSurveyTitleError();
    expect(duplicate.httpStatus).toBe(409);
    expect(duplicate.message).toBe('Ya existe una encuesta con ese título en la sesión');

    const notFound = new SurveyNotFoundError('survey-1');
    expect(notFound.httpStatus).toBe(404);
    expect(notFound.message).toContain('survey-1');

    const questionNotFound = new SurveyQuestionNotFoundError('q-1');
    expect(questionNotFound.httpStatus).toBe(404);
    expect(questionNotFound.message).toContain('q-1');
  });
});
