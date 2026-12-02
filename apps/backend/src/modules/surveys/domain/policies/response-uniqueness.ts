import type { SurveyResponse } from '../entities/survey-response.js';
import { AlreadyAnsweredError } from '../errors/already-answered-error.js';

export type PriorSurveyResponseRef = Pick<SurveyResponse, 'id' | 'surveyId' | 'listMemberId'>;

/**
 * Ensures a stakeholder list member has not already answered the survey
 * regardless of the channel used (invitation or session link) (RS-033).
 */
export function assertNoPriorResponse(existing: PriorSurveyResponseRef | null | undefined): void {
  if (existing) {
    throw new AlreadyAnsweredError();
  }
}
