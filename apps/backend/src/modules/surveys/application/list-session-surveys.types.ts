import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import type { SurveySessionLinkRepository } from '../domain/ports/survey-session-link-repository.js';
import type { SurveySessionReader } from '../domain/ports/survey-session-reader.js';

export interface ListSessionSurveysInput {
  readonly sessionId: string;
  readonly actorId: string;
}

export interface ListSessionSurveysDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly sectionRepository: SurveySectionRepository;
  readonly questionRepository: SurveyQuestionRepository;
  readonly sessionReader: SurveySessionReader;
  readonly sessionLinkRepository: SurveySessionLinkRepository;
  readonly catalogReader: SurveyCatalogReader;
  readonly scaleReader: SurveyScaleReader;
  readonly permissionChecker: SurveyPermissionChecker;
}
