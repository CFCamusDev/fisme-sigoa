import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyInvitationRevoker } from '../domain/ports/survey-invitation-revoker.js';
import type { SurveyParticipationReader } from '../domain/ports/survey-participation-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyResultsCalculator } from '../domain/ports/survey-results-calculator.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';

export interface CloseSurveyInput {
  readonly surveyId: string;
  readonly actorId: string;
  readonly reason?: string;
}

export interface CloseSurveyDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly sectionRepository: SurveySectionRepository;
  readonly questionRepository: SurveyQuestionRepository;
  readonly catalogReader: SurveyCatalogReader;
  readonly scaleReader: SurveyScaleReader;
  readonly participationReader: SurveyParticipationReader;
  readonly invitationRevoker: SurveyInvitationRevoker;
  readonly resultsCalculator: SurveyResultsCalculator;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}
