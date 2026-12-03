import { MinutesExecutionClosedError } from '../errors/minutes-execution-closed-error.js';
import { MinutesSurveysNotClosedError } from '../errors/minutes-surveys-not-closed-error.js';
import type { MinutesSource } from '../ports/minutes-source-reader.js';

/**
 * Precondiciones para generar el acta (RF-042, RS-003): ningún proceso cerrado o anulado, al menos una
 * encuesta y todas cerradas con su resultado guardado. El acta nunca calcula resultados.
 */
export function assertMinutesGenerable(source: MinutesSource): void {
  if (source.executions.some((e) => e.status === 'CLOSED' || e.status === 'VOIDED')) {
    throw new MinutesExecutionClosedError();
  }
  if (source.surveys.length === 0) {
    throw new MinutesSurveysNotClosedError('la sesión no tiene encuestas.');
  }
  if (source.surveys.some((survey) => survey.status !== 'CLOSED')) {
    throw new MinutesSurveysNotClosedError(
      'todas las encuestas de la sesión deben estar cerradas.',
    );
  }
  if (source.surveys.some((survey) => survey.result === null)) {
    throw new MinutesSurveysNotClosedError(
      'alguna encuesta cerrada no tiene resultados guardados.',
    );
  }
}
