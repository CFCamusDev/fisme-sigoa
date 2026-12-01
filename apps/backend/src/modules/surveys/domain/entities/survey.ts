import { SURVEY_STATUSES, type SurveyStatusValue } from '@sigoa/shared';

export const surveyStatuses = SURVEY_STATUSES;
export type SurveyStatus = SurveyStatusValue;

export interface Survey {
  readonly id: string;
  readonly sessionId: string;
  readonly title: string;
  readonly status: SurveyStatus;
  readonly minParticipation: number;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
