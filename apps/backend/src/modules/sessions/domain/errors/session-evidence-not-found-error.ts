import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class SessionEvidenceNotFoundError extends NotFoundError {
  constructor(evidenceId: string) {
    super(`No se encontró la evidencia con ID «${evidenceId}»`);
  }
}
