import { ConflictError } from '../../../../shared/errors/app-error.js';

export class InvitationInvalidTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    super(`No se puede cambiar la invitación del estado «${from}» al estado «${to}».`);
  }
}
