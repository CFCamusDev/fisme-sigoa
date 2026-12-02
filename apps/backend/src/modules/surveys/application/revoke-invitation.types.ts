import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { InvitationRecipientReader } from '../domain/ports/invitation-recipient-reader.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';

export interface RevokeInvitationInput {
  readonly invitationId: string;
  readonly actorId: string;
}

export interface RevokeInvitationDependencies {
  readonly invitationRepository: InvitationRepository;
  readonly surveyRepository: SurveyRepository;
  readonly recipientReader: InvitationRecipientReader;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}
