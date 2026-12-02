export interface SurveyInvitationRevoker {
  revokePending(surveyId: string, at: Date): Promise<number>;
}
