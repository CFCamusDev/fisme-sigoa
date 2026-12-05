import { ForbiddenError } from '../../../../shared/errors/app-error.js';

export const RESPONDENT_NOT_ELIGIBLE_MESSAGE =
  'No es posible registrar tu respuesta con estos datos. Si ya respondiste desde tu invitación, no necesitas hacerlo de nuevo';

/**
 * Raised on the session-link channel both when the DNI is not in the Annex 3 list
 * and when the member already answered, avoiding DNI enumeration (D6, RS-036).
 */
export class RespondentNotEligibleError extends ForbiddenError {
  constructor() {
    super(RESPONDENT_NOT_ELIGIBLE_MESSAGE);
  }
}
