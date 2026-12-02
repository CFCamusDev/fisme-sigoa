import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SessionLinkTokenGenerator } from '../domain/ports/session-link-token-generator.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveySessionLinkRepository } from '../domain/ports/survey-session-link-repository.js';

export interface SetSessionLinkInput {
  readonly surveyId: string;
  readonly enabled: boolean;
  readonly actorId: string;
}

export interface SetSessionLinkDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly sessionLinkRepository: SurveySessionLinkRepository;
  readonly tokenGenerator: SessionLinkTokenGenerator;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  /** Public base URL of the application (APP_PUBLIC_URL), without trailing slash handling. */
  readonly publicBaseUrl: string;
  readonly clock?: () => Date;
}
