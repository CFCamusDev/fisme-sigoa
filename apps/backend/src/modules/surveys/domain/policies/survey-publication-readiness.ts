import type { SurveyQuestionType } from '../entities/survey-question.js';
import { SurveyNotPublishableError } from '../errors/survey-not-publishable-error.js';

export interface PublishableQuestionCheck {
  readonly id: string;
  readonly type: SurveyQuestionType;
  readonly scaleId: string | null;
}

export function assertSurveyPublishable(questions: readonly PublishableQuestionCheck[]): void {
  if (questions.length === 0) {
    throw new SurveyNotPublishableError(
      [],
      'No se puede publicar una encuesta que no contiene preguntas.',
    );
  }

  const missingScaleQuestionIds = questions
    .filter((question) => (question.type === 'OE' || question.type === 'AG') && !question.scaleId)
    .map((question) => question.id);

  if (missingScaleQuestionIds.length > 0) {
    throw new SurveyNotPublishableError(missingScaleQuestionIds);
  }
}
