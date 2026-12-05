import { NotFoundError } from '../../../../shared/errors/app-error.js';

/**
 * The session link cannot be served. The reason (deactivated, regenerated, closed survey)
 * is never revealed to the person who opened it.
 */
export class SessionLinkUnavailableError extends NotFoundError {
  constructor() {
    super('La encuesta no está disponible');
  }
}
