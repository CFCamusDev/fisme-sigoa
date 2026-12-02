import type { SurveyResultsDataReader } from '../domain/ports/survey-results-data-reader.js';
import type { SurveyResultsRepository } from '../domain/ports/survey-results-repository.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';

export interface CalculateSurveyResultsInput {
  readonly surveyId: string;
  readonly actorId: string;
}

export interface CalculateSurveyResultsDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly resultsRepository: SurveyResultsRepository;
  readonly dataReader: SurveyResultsDataReader;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly clock?: () => Date;
}
