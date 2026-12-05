import type { SessionConvocationDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ConvocationInProgressError,
  SessionAlreadyConvokedError,
  SessionNotConvokedError,
  SessionNotFoundError,
  SessionUnchangedSinceConvocationError,
} from '../domain/errors/index.js';
import {
  assertConvocable,
  buildConvocationContent,
  detectSessionChange,
} from '../domain/policies/convocation-content.js';
import { CONVOCATION_CLAIM_LEASE_MS } from '../domain/policies/convocation-recipient-status.js';
import type {
  ConvocationMailItem,
  ConvocationMailResult,
  ConvocationMailer,
  SessionConvocationRecipientReader,
  SessionConvocationRepository,
  SessionPermissionChecker,
  SessionRepository,
} from '../domain/ports/index.js';
import type { CreatedConvocation } from '../domain/ports/session-convocation-repository.js';
import { buildConvocationDto } from './convocation-dto.js';
import type { ConvokeSessionCommand } from './convoke-session.types.js';

export interface ConvokeSessionDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findByIdForUpdate'>;
  readonly convocationRepository: SessionConvocationRepository;
  readonly recipientReader: SessionConvocationRecipientReader;
  readonly mailer: ConvocationMailer;
  readonly permissionChecker: SessionPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Convoca por correo a las personas de la lista de una sesión, o envía una actualización
 * (HU-083, RF-032, RF-036). El lote y su auditoría se confirman en una sola transacción con la
 * fila de la sesión bloqueada; el envío ocurre después, fuera de la transacción.
 */
export class ConvokeSessionUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ConvokeSessionDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ConvokeSessionCommand): Promise<SessionConvocationDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });

    const created = await this.deps.unitOfWork.run(async () => await this.prepare(command));

    const results = await this.send(created, command);
    await this.recordResults(results);

    const recipients = await this.deps.convocationRepository.listRecipients(created.convocation.id);
    return buildConvocationDto(created.convocation, recipients);
  }

  private async prepare(command: ConvokeSessionCommand): Promise<CreatedConvocation> {
    const session = await this.deps.sessionRepository.findByIdForUpdate(command.sessionId);
    if (!session) {
      throw new SessionNotFoundError(command.sessionId);
    }

    const now = this.clock();
    const latest = await this.deps.convocationRepository.findLatestBySession(session.id);

    if (command.kind === 'CONVOCATION') {
      if (latest) {
        throw new SessionAlreadyConvokedError();
      }
    } else {
      if (!latest) {
        throw new SessionNotConvokedError();
      }
      const inProgress = await this.deps.convocationRepository.hasActiveClaim({
        convocationId: latest.id,
        now,
        leaseMs: CONVOCATION_CLAIM_LEASE_MS,
      });
      if (inProgress) {
        throw new ConvocationInProgressError();
      }
      if (detectSessionChange(latest.snapshot, session).length === 0) {
        throw new SessionUnchangedSinceConvocationError();
      }
    }

    const candidates = await this.deps.recipientReader.listEligible(session.id);
    const withEmail = candidates.filter(
      (candidate): candidate is typeof candidate & { email: string } => candidate.email !== null,
    );

    assertConvocable({
      listId: session.stakeholderListId,
      eligibleWithEmailCount: withEmail.length,
      sessionDate: session.sessionDate,
      startTime: session.startTime,
      now,
    });

    const created = await this.deps.convocationRepository.create({
      sessionId: session.id,
      kind: command.kind,
      message: command.message ?? null,
      snapshot: buildConvocationContent(session),
      withoutEmailCount: candidates.length - withEmail.length,
      createdBy: command.actorId,
      now,
      recipients: withEmail.map((candidate) => ({
        listMemberId: candidate.listMemberId,
        email: candidate.email,
        fullName: candidate.fullName,
      })),
    });

    // Se valida la respuesta antes de confirmar la transacción (sin fallo de serialización posterior).
    buildConvocationDto(created.convocation, created.recipients);

    await this.deps.auditLogger.log({
      action: 'CREATE',
      entity: 'SessionConvocation',
      entityId: created.convocation.id,
      actor: command.actorId,
      ip: command.ip ?? undefined,
      after: {
        sessionId: session.id,
        kind: command.kind,
        recipientCount: created.recipients.length,
        withoutEmailCount: created.convocation.withoutEmailCount,
      },
    });

    return created;
  }

  private async send(
    created: CreatedConvocation,
    command: ConvokeSessionCommand,
  ): Promise<readonly ConvocationMailResult[]> {
    const items: ConvocationMailItem[] = created.recipients.map((recipient) => ({
      recipientId: recipient.id,
      to: recipient.email,
      fullName: recipient.fullName,
      kind: command.kind,
      message: created.convocation.message,
      content: created.convocation.snapshot,
    }));

    try {
      return await this.deps.mailer.sendBatch(items);
    } catch {
      return items.map((item) => ({ recipientId: item.recipientId, sent: false }));
    }
  }

  private async recordResults(results: readonly ConvocationMailResult[]): Promise<void> {
    for (const result of results) {
      if (result.sent) {
        await this.deps.convocationRepository.markSent(result.recipientId, this.clock());
      } else {
        await this.deps.convocationRepository.markFailed(result.recipientId, 'DELIVERY_FAILED');
      }
    }
  }
}
