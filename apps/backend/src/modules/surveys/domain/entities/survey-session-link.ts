export interface SurveySessionLink {
  readonly id: string;
  readonly surveyId: string;
  /** SHA-256 of the current token; null means the link is deactivated. */
  readonly tokenHash: string | null;
  readonly enabledAt: Date | null;
  readonly enabledBy: string | null;
  readonly disabledAt: Date | null;
  readonly disabledBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
