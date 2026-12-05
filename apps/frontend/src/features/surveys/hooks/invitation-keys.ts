import type { InvitationStatusValue } from '@sigoa/shared';

export const invitationKeys = {
  all: ['survey-invitations'] as const,
  bySurvey: (surveyId: string) => ['survey-invitations', surveyId] as const,
  list: (
    surveyId: string,
    params: { page: number; pageSize: number; status?: InvitationStatusValue },
  ) => ['survey-invitations', surveyId, params] as const,
};
