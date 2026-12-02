import type { SurveyParticipationSummaryReader } from '../domain/ports/survey-participation-summary-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';

export interface GetSurveyParticipationInput {
  readonly surveyId: string;
  readonly actorId: string;
}

export interface GetSurveyParticipationDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly summaryReader: SurveyParticipationSummaryReader;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly clock?: () => Date;
}
