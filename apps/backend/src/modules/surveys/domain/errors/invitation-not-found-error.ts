import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class InvitationNotFoundError extends NotFoundError {
  constructor(invitationId: string) {
    super(`No se encontró la invitación «${invitationId}».`);
  }
}
