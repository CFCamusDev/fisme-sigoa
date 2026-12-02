import type { SurveySessionLink } from '../entities/survey-session-link.js';

export interface ActivateSessionLinkInput {
  readonly surveyId: string;
  readonly tokenHash: string;
  readonly actorId: string;
  readonly at: Date;
}

export interface DeactivateSessionLinkInput {
  readonly surveyId: string;
  readonly actorId: string;
  readonly at: Date;
}

export interface SurveySessionLinkRepository {
  findBySurvey(surveyId: string): Promise<SurveySessionLink | null>;
  /** Returns the ids (among the given ones) whose link currently has a token. */
  listActiveSurveyIds(surveyIds: readonly string[]): Promise<readonly string[]>;
  findActiveByTokenHash(tokenHash: string): Promise<SurveySessionLink | null>;
  /** Creates or replaces the active token of the survey (rotates the previous one). */
  activate(input: ActivateSessionLinkInput): Promise<SurveySessionLink>;
  /** Clears the token; returns false when there was no active token (nothing changed). */
  deactivate(input: DeactivateSessionLinkInput): Promise<boolean>;
}
