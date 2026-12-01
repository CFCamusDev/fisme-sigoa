import { describe, expect, it } from 'vitest';
import { SAMPLE_SURVEY_DTO } from '../test/surveys-fixtures';
import { findQuestionsWithoutScale } from './survey-readiness';

describe('findQuestionsWithoutScale (T-034-20)', () => {
  it('lists the closed questions without scale', () => {
    const missing = findQuestionsWithoutScale(SAMPLE_SURVEY_DTO);
    expect(missing.map((question) => question.id)).toEqual(['q-ag-no-scale']);
  });

  it('ignores open and respondent questions', () => {
    const allClosedHaveScale = {
      ...SAMPLE_SURVEY_DTO,
      sections: SAMPLE_SURVEY_DTO.sections.map((section) => ({
        ...section,
        questions: section.questions.map((question) =>
          question.type === 'OE' || question.type === 'AG'
            ? { ...question, scaleId: 'scale-1', scaleName: 'Escala' }
            : question,
        ),
      })),
    };

    expect(findQuestionsWithoutScale(allClosedHaveScale)).toEqual([]);
  });
});
