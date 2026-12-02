import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { InvitationMailer } from '../domain/ports/invitation-mailer.js';
import type { InvitationRecipientReader } from '../domain/ports/invitation-recipient-reader.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../domain/ports/invitation-token-generator.js';
import type { InvitationTtlProvider } from '../domain/ports/invitation-ttl-provider.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';

export interface ResendPendingInvitationsInput {
  readonly surveyId: string;
  readonly actorId: string;
}

export interface ResendPendingInvitationsDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly invitationRepository: InvitationRepository;
  readonly recipientReader: InvitationRecipientReader;
  readonly tokenGenerator: InvitationTokenGenerator;
  readonly ttlProvider: InvitationTtlProvider;
  readonly invitationMailer: InvitationMailer;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}
