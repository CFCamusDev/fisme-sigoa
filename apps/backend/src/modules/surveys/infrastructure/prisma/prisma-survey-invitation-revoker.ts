import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type { SurveyInvitationRevoker } from '../../domain/ports/survey-invitation-revoker.js';

export class PrismaSurveyInvitationRevoker implements SurveyInvitationRevoker {
  constructor(private readonly invitationRepository: InvitationRepository) {}

  async revokePending(surveyId: string, at: Date): Promise<number> {
    return await this.invitationRepository.revokeActiveBySurvey(surveyId, at);
  }
}
