import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { LogoUrlResolver } from '../../shared/branding/logo-url-resolver.js';
import type { EmailSender } from '../../shared/email/email-sender.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { ConvokeSessionUseCase } from './application/convoke-session.js';
import { EditSessionUseCase } from './application/edit-session.js';
import { GetSessionConvocationsUseCase } from './application/get-session-convocations.js';
import { ListSessionAttendeesUseCase } from './application/list-session-attendees.js';
import { ListSessionsByExecutionUseCase } from './application/list-sessions-by-execution.js';
import { RegisterAttendeesUseCase } from './application/register-attendees.js';
import { RegisterSessionUseCase } from './application/register-session.js';
import { DeleteSessionEvidenceUseCase } from './application/delete-session-evidence.js';
import { ListSessionEvidencesUseCase } from './application/list-session-evidences.js';
import { RetryConvocationUseCase } from './application/retry-convocation.js';
import { AddSessionEvidenceLinkUseCase } from './application/add-session-evidence-link.js';
import { UploadSessionEvidenceUseCase } from './application/upload-session-evidence.js';
import type { FileStorage } from '../../shared/storage/file-storage.js';
import type { SessionEvidenceFreezeChecker } from './domain/ports/session-evidence-freeze-checker.js';
import type { SessionPermissionChecker } from './domain/ports/session-permission-checker.js';
import { createExecutionSessionsRouter } from './infrastructure/http/execution-sessions.routes.js';
import { SessionEvidencesController } from './infrastructure/http/session-evidences.controller.js';
import {
  createEvidencesRouter,
  createSessionEvidencesRouter,
} from './infrastructure/http/session-evidences.routes.js';
import { SessionsController } from './infrastructure/http/sessions.controller.js';
import {
  createSessionsRouter,
  type SessionRoutePermissionScope,
} from './infrastructure/http/sessions.routes.js';
import {
  EmailConvocationMailer,
  type ConvocationMailerLogger,
} from './infrastructure/email/email-convocation-mailer.js';
import { PrismaAttendeeRepository } from './infrastructure/prisma/prisma-attendee-repository.js';
import { PrismaConvocationActorReader } from './infrastructure/prisma/prisma-convocation-actor-reader.js';
import { PrismaSessionEvidenceRepository } from './infrastructure/prisma/prisma-session-evidence-repository.js';
import { PrismaSessionConvocationRecipientReader } from './infrastructure/prisma/prisma-session-convocation-recipient-reader.js';
import { PrismaSessionConvocationRepository } from './infrastructure/prisma/prisma-session-convocation-repository.js';
import { PrismaSessionDocumentStatusReader } from './infrastructure/prisma/prisma-session-document-status-reader.js';
import { PrismaSessionExecutionRepository } from './infrastructure/prisma/prisma-session-execution-repository.js';
import { PrismaSessionListMemberReader } from './infrastructure/prisma/prisma-session-list-member-reader.js';
import { PrismaSessionProcessExecutionReader } from './infrastructure/prisma/prisma-session-process-execution-reader.js';
import { PrismaSessionRepository } from './infrastructure/prisma/prisma-session-repository.js';
import { PrismaSessionStakeholderListReader } from './infrastructure/prisma/prisma-session-stakeholder-list-reader.js';
import { FileStorageSessionEvidenceStorage } from './infrastructure/storage/file-storage-session-evidence-storage.js';

export interface SessionsModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: SessionRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: SessionPermissionChecker;
  readonly freezeChecker: SessionEvidenceFreezeChecker;
  readonly emailSender: EmailSender;
  readonly logoUrlResolver: LogoUrlResolver;
  readonly fileStorage: FileStorage;
  readonly logger?: ConvocationMailerLogger;
  readonly clock?: () => Date;
}

export interface SessionsModuleRouters {
  readonly sessions: Router;
  readonly executionSessions: Router;
  readonly sessionEvidences: Router;
  readonly evidences: Router;
}

export function createSessionsModule(deps?: SessionsModuleDependencies): SessionsModuleRouters {
  if (!deps) {
    return {
      sessions: Router(),
      executionSessions: Router(),
      sessionEvidences: Router(),
      evidences: Router(),
    };
  }

  const sessionRepository = new PrismaSessionRepository(deps.dbProvider);
  const sessionExecutionRepository = new PrismaSessionExecutionRepository(deps.dbProvider);
  const attendeeRepository = new PrismaAttendeeRepository(deps.dbProvider);
  const processExecutionReader = new PrismaSessionProcessExecutionReader(deps.dbProvider);
  const stakeholderListReader = new PrismaSessionStakeholderListReader(deps.dbProvider);
  const sessionListMemberReader = new PrismaSessionListMemberReader(deps.dbProvider);

  const registerSessionUseCase = new RegisterSessionUseCase({
    sessionRepository,
    sessionExecutionRepository,
    processExecutionReader,
    stakeholderListReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const editSessionUseCase = new EditSessionUseCase({
    sessionRepository,
    sessionExecutionRepository,
    attendeeRepository,
    processExecutionReader,
    stakeholderListReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listSessionsByExecutionUseCase = new ListSessionsByExecutionUseCase({
    sessionReader: sessionExecutionRepository,
    processExecutionReader,
    documentStatusReader: new PrismaSessionDocumentStatusReader(deps.dbProvider),
    permissionChecker: deps.permissionChecker,
  });

  const registerAttendeesUseCase = new RegisterAttendeesUseCase({
    sessionRepository,
    attendeeRepository,
    processExecutionReader,
    sessionListMemberReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listSessionAttendeesUseCase = new ListSessionAttendeesUseCase({
    sessionReader: sessionExecutionRepository,
    attendeeRepository,
    sessionListMemberReader,
    permissionChecker: deps.permissionChecker,
  });

  const convocationRepository = new PrismaSessionConvocationRepository(deps.dbProvider);
  const convocationRecipientReader = new PrismaSessionConvocationRecipientReader(deps.dbProvider);
  const convocationMailer = new EmailConvocationMailer({
    emailSender: deps.emailSender,
    logoUrlResolver: deps.logoUrlResolver,
    logger: deps.logger,
  });

  const convokeSessionUseCase = new ConvokeSessionUseCase({
    sessionRepository,
    convocationRepository,
    recipientReader: convocationRecipientReader,
    mailer: convocationMailer,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const retryConvocationUseCase = new RetryConvocationUseCase({
    sessionRepository,
    convocationRepository,
    mailer: convocationMailer,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const getSessionConvocationsUseCase = new GetSessionConvocationsUseCase({
    sessionRepository,
    convocationRepository,
    recipientReader: convocationRecipientReader,
    actorReader: new PrismaConvocationActorReader(deps.dbProvider),
    permissionChecker: deps.permissionChecker,
    clock: deps.clock,
  });

  const evidenceRepository = new PrismaSessionEvidenceRepository(deps.dbProvider);
  const evidenceStorage = new FileStorageSessionEvidenceStorage(deps.fileStorage);

  const uploadSessionEvidenceUseCase = new UploadSessionEvidenceUseCase({
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    evidenceStorage,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    logger: deps.logger,
    clock: deps.clock,
  });

  const addSessionEvidenceLinkUseCase = new AddSessionEvidenceLinkUseCase({
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listSessionEvidencesUseCase = new ListSessionEvidencesUseCase({
    sessionRepository,
    evidenceRepository,
    freezeChecker: deps.freezeChecker,
    permissionChecker: deps.permissionChecker,
  });

  const deleteSessionEvidenceUseCase = new DeleteSessionEvidenceUseCase({
    sessionRepository,
    processExecutionReader,
    evidenceRepository,
    freezeChecker: deps.freezeChecker,
    evidenceStorage,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    logger: deps.logger,
  });

  const evidencesController = new SessionEvidencesController({
    uploadSessionEvidenceUseCase,
    listSessionEvidencesUseCase,
    deleteSessionEvidenceUseCase,
    addSessionEvidenceLinkUseCase,
  });

  const controller = new SessionsController({
    getSessionConvocationsUseCase,
    convokeSessionUseCase,
    retryConvocationUseCase,
    registerSessionUseCase,
    editSessionUseCase,
    listSessionsByExecutionUseCase,
    registerAttendeesUseCase,
    listSessionAttendeesUseCase,
  });

  return {
    sessions: createSessionsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    sessionEvidences: createSessionEvidencesRouter({
      controller: evidencesController,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    evidences: createEvidencesRouter({
      controller: evidencesController,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    executionSessions: createExecutionSessionsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
  };
}

export * from './domain/entities/attendee.js';
export * from './domain/entities/session-modality.js';
export * from './domain/entities/session-stakeholder-type.js';
export * from './domain/entities/session.js';
export * from './domain/policies/attendee-selection.js';
export * from './domain/policies/session-execution-rule.js';
export * from './domain/errors/index.js';
export * from './domain/ports/index.js';
export * from './application/attendee-dto.js';
export * from './application/session-dto.js';
export * from './application/list-session-attendees.js';
export * from './application/list-session-attendees.types.js';
export * from './application/register-attendees.js';
export * from './application/register-attendees.types.js';
export * from './application/register-session.js';
export * from './application/register-session.types.js';
export * from './application/edit-session.js';
export * from './application/edit-session.types.js';
export * from './application/list-sessions-by-execution.js';
export * from './application/list-sessions-by-execution.types.js';
export * from './infrastructure/http/sessions.controller.js';
export * from './infrastructure/http/sessions.routes.js';
export * from './infrastructure/http/execution-sessions.routes.js';
export * from './infrastructure/prisma/prisma-execution-board-sessions-reader.js';
export * from './domain/entities/convocation-kind.js';
export * from './domain/policies/convocation-content.js';
export * from './domain/policies/convocation-recipient-status.js';
export * from './application/convocation-dto.js';
export * from './application/convoke-session.js';
export * from './application/convoke-session.types.js';
export * from './infrastructure/email/email-convocation-mailer.js';
export * from './infrastructure/prisma/prisma-session-convocation-recipient-reader.js';
export * from './infrastructure/prisma/prisma-session-convocation-repository.js';
export * from './application/retry-convocation.js';
export * from './application/get-session-convocations.js';
export * from './domain/policies/convocation-block-reason.js';
export * from './infrastructure/prisma/prisma-convocation-actor-reader.js';
export * from './domain/entities/session-evidence.js';
export * from './domain/policies/evidence-freeze-rules.js';
export * from './domain/policies/evidence-upload-rules.js';
export * from './application/session-evidence-dto.js';
export * from './application/upload-session-evidence.js';
export * from './application/upload-session-evidence.types.js';
export * from './application/list-session-evidences.js';
export * from './application/list-session-evidences.types.js';
export * from './infrastructure/http/session-evidences.routes.js';
export * from './infrastructure/http/session-evidences.controller.js';
export * from './infrastructure/prisma/prisma-session-evidence-repository.js';
export * from './infrastructure/storage/file-storage-session-evidence-storage.js';
export * from './application/delete-session-evidence.js';
export * from './application/delete-session-evidence.types.js';
