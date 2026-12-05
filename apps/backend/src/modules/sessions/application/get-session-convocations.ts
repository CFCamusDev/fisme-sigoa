import {
  CONVOCATION_HISTORY_MAX,
  sessionConvocationOverviewSchema,
  type SessionConvocationOverview,
} from '@sigoa/shared';
import { SessionNotFoundError } from '../domain/errors/index.js';
import {
  getConvocableBlockReason,
  type ConvocationBlockReason,
} from '../domain/policies/convocation-block-reason.js';
import {
  buildConvocationContent,
  detectSessionChange,
} from '../domain/policies/convocation-content.js';
import {
  CONVOCATION_CLAIM_LEASE_MS,
  selectRetryable,
} from '../domain/policies/convocation-recipient-status.js';
import type {
  ConvocationActorReader,
  SessionConvocationRecipientReader,
  SessionConvocationRepository,
  SessionPermissionChecker,
  SessionRepository,
} from '../domain/ports/index.js';
import { buildConvocationDto } from './convocation-dto.js';

export interface GetSessionConvocationsQuery {
  readonly actorId: string;
  readonly sessionId: string;
}

export interface GetSessionConvocationsDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findById'>;
  readonly convocationRepository: SessionConvocationRepository;
  readonly recipientReader: SessionConvocationRecipientReader;
  readonly actorReader: ConvocationActorReader;
  readonly permissionChecker: SessionPermissionChecker;
  readonly clock?: () => Date;
}

/**
 * Estado de la convocatoria de una sesión: vista previa, elegibilidad, aviso de cambio, último
 * lote e historial (HU-083, RF-032). Solo lectura; nunca devuelve correos (Ley N° 29733).
 */
export class GetSessionConvocationsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: GetSessionConvocationsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(query: GetSessionConvocationsQuery): Promise<SessionConvocationOverview> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'sesion.ver',
      scope: 'GLOBAL',
    });

    const session = await this.deps.sessionRepository.findById(query.sessionId);
    if (!session) {
      throw new SessionNotFoundError(query.sessionId);
    }

    const now = this.clock();
    const candidates = await this.deps.recipientReader.listEligible(session.id);
    const withEmailCount = candidates.filter((candidate) => candidate.email !== null).length;
    const withoutEmail = candidates
      .filter((candidate) => candidate.email === null)
      .map((candidate) => ({ listMemberId: candidate.listMemberId, fullName: candidate.fullName }));

    const history = await this.deps.convocationRepository.listHistory(
      session.id,
      CONVOCATION_HISTORY_MAX,
    );
    const latestRecord = history[0]?.convocation ?? null;
    const latestRecipients = latestRecord
      ? await this.deps.convocationRepository.listRecipients(latestRecord.id)
      : [];
    const inProgress = latestRecord
      ? await this.deps.convocationRepository.hasActiveClaim({
          convocationId: latestRecord.id,
          now,
          leaseMs: CONVOCATION_CLAIM_LEASE_MS,
        })
      : false;

    const names = await this.deps.actorReader.findNames(
      history.map((item) => item.convocation.createdBy),
    );
    const nameOf = (userId: string): string | null => names.get(userId) ?? null;

    const convocable = getConvocableBlockReason({
      listId: session.stakeholderListId,
      eligibleWithEmailCount: withEmailCount,
      sessionDate: session.sessionDate,
      startTime: session.startTime,
      now,
    });

    const changedFields = latestRecord ? detectSessionChange(latestRecord.snapshot, session) : [];

    const convokeBlockReason: ConvocationBlockReason | null = latestRecord
      ? 'ALREADY_CONVOKED'
      : convocable;
    let updateBlockReason: ConvocationBlockReason | null;
    if (!latestRecord) {
      updateBlockReason = 'NOT_CONVOKED';
    } else if (inProgress) {
      updateBlockReason = 'IN_PROGRESS';
    } else if (changedFields.length === 0) {
      updateBlockReason = 'UNCHANGED';
    } else {
      updateBlockReason = convocable;
    }

    return sessionConvocationOverviewSchema.parse({
      sessionId: session.id,
      status: latestRecord ? 'CONVOKED' : 'NOT_CONVOKED',
      preview: buildConvocationContent(session),
      eligibility: { withEmailCount, withoutEmail },
      canConvoke: convokeBlockReason === null,
      convokeBlockReason,
      change: { changed: changedFields.length > 0, fields: [...changedFields] },
      canUpdate: updateBlockReason === null,
      updateBlockReason,
      retryableCount: selectRetryable(latestRecipients).length,
      inProgress,
      latest: latestRecord
        ? {
            ...buildConvocationDto(latestRecord, latestRecipients),
            createdByName: nameOf(latestRecord.createdBy),
          }
        : null,
      history: history.map((item) => ({
        id: item.convocation.id,
        kind: item.convocation.kind,
        createdAt: item.convocation.createdAt.toISOString(),
        createdBy: item.convocation.createdBy,
        createdByName: nameOf(item.convocation.createdBy),
        summary: {
          sent: item.sent,
          failed: item.failed,
          pending: item.pending,
          withoutEmail: item.convocation.withoutEmailCount,
        },
      })),
    });
  }
}
