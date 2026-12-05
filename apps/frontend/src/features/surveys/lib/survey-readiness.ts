import type { SurveyDto, SurveyQuestionDto } from '@sigoa/shared';

export function findQuestionsWithoutScale(survey: SurveyDto): SurveyQuestionDto[] {
  return survey.sections
    .flatMap((section) => section.questions)
    .filter((question) => (question.type === 'OE' || question.type === 'AG') && !question.scaleId);
}
