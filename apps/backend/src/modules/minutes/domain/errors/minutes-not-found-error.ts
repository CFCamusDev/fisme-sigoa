import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class MinutesNotFoundError extends NotFoundError {
  constructor(sessionId: string) {
    super(`La sesión «${sessionId}» todavía no tiene un acta.`);
  }
}
