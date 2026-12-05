import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyNotPublishableError extends ConflictError {
  public readonly missingScaleQuestionIds: readonly string[];

  constructor(missingScaleQuestionIds: readonly string[], message?: string) {
    super(
      message ??
        'No se puede publicar la encuesta porque tiene preguntas cerradas sin escala asignada.',
    );
    this.missingScaleQuestionIds = missingScaleQuestionIds;
  }
}
