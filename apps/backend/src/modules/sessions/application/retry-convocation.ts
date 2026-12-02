import type { SessionConvocationDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ConvocationInProgressError,
  ConvocationNothingToRetryError,
  SessionNotConvokedError,
  SessionNotFoundError,
} from '../domain/errors/index.js';
import { CONVOCATION_CLAIM_LEASE_MS } from '../domain/policies/convocation-recipient-status.js';
import type {
  ConvocationMailItem,
  ConvocationMailResult,
  ConvocationMailer,
  SessionConvocationRepository,
  SessionPermissionChecker,
  SessionRepository,
} from '../domain/ports/index.js';
import type {
  ConvocationRecipientRecord,
  ConvocationRecord,
} from '../domain/ports/session-convocation-repository.js';
import { buildConvocationDto } from './convocation-dto.js';

export interface RetryConvocationCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly sessionId: string;
}

export interface RetryConvocationDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findByIdForUpdate'>;
  readonly convocationRepository: SessionConvocationRepository;
  readonly mailer: ConvocationMailer;
  readonly permissionChecker: SessionPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

interface ClaimedBatch {
  readonly convocation: ConvocationRecord;
  readonly claimed: readonly ConvocationRecipientRecord[];
}

/**
 * Reintenta el envío del último lote solo a las personas Fallida o Pendiente (HU-083, RF-036).
 * La reclamación es una actualización condicional: quien no gana filas no envía nada.
 */
export class RetryConvocationUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: RetryConvocationDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: RetryConvocationCommand): Promise<SessionConvocationDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });

    const batch = await this.deps.unitOfWork.run(async () => await this.claim(command));

    const results = await this.send(batch);
    for (const result of results) {
      if (result.sent) {
        await this.deps.convocationRepository.markSent(result.recipientId, this.clock());
      } else {
        await this.deps.convocationRepository.markFailed(result.recipientId, 'DELIVERY_FAILED');
      }
    }

    const recipients = await this.deps.convocationRepository.listRecipients(batch.convocation.id);
    return buildConvocationDto(batch.convocation, recipients);
  }

  private async claim(command: RetryConvocationCommand): Promise<ClaimedBatch> {
    const session = await this.deps.sessionRepository.findByIdForUpdate(command.sessionId);
    if (!session) {
      throw new SessionNotFoundError(command.sessionId);
    }

    const convocation = await this.deps.convocationRepository.findLatestBySession(session.id);
    if (!convocation) {
      throw new SessionNotConvokedError();
    }

    const now = this.clock();
    const claimed = await this.deps.convocationRepository.claimRecipients({
      convocationId: convocation.id,
      now,
      leaseMs: CONVOCATION_CLAIM_LEASE_MS,
    });

    if (claimed.length === 0) {
      const inProgress = await this.deps.convocationRepository.hasActiveClaim({
        convocationId: convocation.id,
        now,
        leaseMs: CONVOCATION_CLAIM_LEASE_MS,
      });
      throw inProgress ? new ConvocationInProgressError() : new ConvocationNothingToRetryError();
    }

    await this.deps.auditLogger.log({
      action: 'UPDATE',
      entity: 'SessionConvocation',
      entityId: convocation.id,
      actor: command.actorId,
      ip: command.ip ?? undefined,
      after: { sessionId: session.id, retried: claimed.length },
    });

    return { convocation, claimed };
  }

  private async send(batch: ClaimedBatch): Promise<readonly ConvocationMailResult[]> {
    const items: ConvocationMailItem[] = batch.claimed.map((recipient) => ({
      recipientId: recipient.id,
      to: recipient.email,
      fullName: recipient.fullName,
      kind: batch.convocation.kind,
      message: batch.convocation.message,
      content: batch.convocation.snapshot,
    }));

    try {
      return await this.deps.mailer.sendBatch(items);
    } catch {
      return items.map((item) => ({ recipientId: item.recipientId, sent: false }));
    }
  }
}
