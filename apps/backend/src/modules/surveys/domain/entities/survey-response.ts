import type { ResponseChannelValue } from '@sigoa/shared';

export type ResponseChannel = ResponseChannelValue;

export interface SurveyResponse {
  readonly id: string;
  readonly surveyId: string;
  readonly listMemberId: string;
  readonly channel: ResponseChannel;
  readonly invitationId: string | null;
  readonly respondentName: string | null;
  readonly respondentPosition: string | null;
  readonly declarationAccepted: boolean;
  readonly submittedAt: Date;
  readonly createdAt: Date;
}
