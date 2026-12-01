import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyMinParticipationProvider } from '../domain/ports/survey-min-participation-provider.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyProcessExecutionReader } from '../domain/ports/survey-process-execution-reader.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import type { SurveySessionReader } from '../domain/ports/survey-session-reader.js';
import type { SurveyTemplateReader } from '../domain/ports/survey-template-reader.js';

export interface CreateSurveyFromTemplateInput {
  readonly sessionId: string;
  readonly title: string;
  readonly executionIds?: readonly string[];
  readonly actorId: string;
}

export interface CreateSurveyFromTemplateDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly sectionRepository: SurveySectionRepository;
  readonly questionRepository: SurveyQuestionRepository;
  readonly sessionReader: SurveySessionReader;
  readonly executionReader: SurveyProcessExecutionReader;
  readonly catalogReader: SurveyCatalogReader;
  readonly templateReader: SurveyTemplateReader;
  readonly scaleReader: SurveyScaleReader;
  readonly minParticipationProvider: SurveyMinParticipationProvider;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}
