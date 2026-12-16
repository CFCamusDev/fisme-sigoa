import { statusLabelEs } from '@sigoa/shared';
import { ConflictError } from '../../../../shared/errors/app-error.js';

export class InvitationInvalidTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    const toLabel = statusLabelEs(to);
    super(
      from === to
        ? `No se puede cambiar el estado de la invitación porque ya está ${toLabel}.`
        : `No se puede cambiar la invitación de ${statusLabelEs(from)} a ${toLabel}.`,
    );
  }
}
