import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyLowParticipationError extends ConflictError {
  public readonly answered: number;
  public readonly minParticipation: number;

  constructor(answered: number, minParticipation: number) {
    const message = `La encuesta tiene ${answered} respuestas y la participación mínima es ${minParticipation}. Indica un motivo para confirmar el cierre.`;
    super(message, [{ field: 'reason', message }]);
    this.answered = answered;
    this.minParticipation = minParticipation;
  }
}
