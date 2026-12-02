import type { EligibleRespondentRef } from '../policies/respondent-eligibility.js';

export type SurveyRespondentMatch = EligibleRespondentRef;

export interface SurveyRespondentReader {
  findByDni(surveyId: string, dni: string): Promise<SurveyRespondentMatch | null>;
}
