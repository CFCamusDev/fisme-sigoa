import type { SurveyInvitationRevoker } from '../../domain/ports/survey-invitation-revoker.js';

/**
 * Adaptador temporal de revocación de tokens hasta que HU-036 implemente las invitaciones.
 */
export class EmptySurveyInvitationRevoker implements SurveyInvitationRevoker {
  async revokePending(_surveyId: string, _at: Date): Promise<number> {
    return 0;
  }
}
