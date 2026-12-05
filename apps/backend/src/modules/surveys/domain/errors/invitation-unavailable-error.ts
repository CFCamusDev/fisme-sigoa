import { NotFoundError } from '../../../../shared/errors/app-error.js';

/**
 * Raised when a public invitation link cannot be served (unknown, revoked,
 * expired, or survey not published).
 */
export class InvitationUnavailableError extends NotFoundError {
  constructor(message = 'La encuesta no está disponible') {
    super(message);
  }
}
