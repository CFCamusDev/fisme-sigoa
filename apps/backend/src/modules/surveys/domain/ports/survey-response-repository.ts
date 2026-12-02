import type { ResponseChannel, SurveyResponse } from '../entities/survey-response.js';

export interface CreateSurveyResponseInput {
  readonly id?: string;
  readonly surveyId: string;
  readonly listMemberId: string;
  readonly channel: ResponseChannel;
  readonly invitationId?: string | null;
  readonly respondentName?: string | null;
  readonly respondentPosition?: string | null;
  readonly declarationAccepted: boolean;
  readonly submittedAt: Date;
}

export interface SurveyResponseRepository {
  create(input: CreateSurveyResponseInput): Promise<SurveyResponse>;
  findByMember(surveyId: string, listMemberId: string): Promise<SurveyResponse | null>;
  countBySurvey(surveyId: string): Promise<number>;
}
