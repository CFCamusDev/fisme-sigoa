import type { SurveyResultParametersSnapshot, SurveyResultPayload } from '@sigoa/shared';

export interface SurveyResultSnapshot {
  readonly surveyId: string;
  readonly totalRespondents: number;
  readonly payload: SurveyResultPayload;
  readonly parametersSnapshot: SurveyResultParametersSnapshot;
  readonly calculatedBy: string;
  readonly calculatedAt: Date;
}

/**
 * Stored results are immutable evidence (RN-007): there is no update or delete.
 */
export interface SurveyResultsRepository {
  save(snapshot: SurveyResultSnapshot): Promise<void>;
  findBySurvey(surveyId: string): Promise<SurveyResultSnapshot | null>;
}
