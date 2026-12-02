import { randomUUID } from 'node:crypto';
import type {
  SessionConvocation as PrismaConvocationRow,
  SessionConvocationRecipient as PrismaRecipientRow,
} from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ConvocationFailureReason } from '../../domain/policies/convocation-recipient-status.js';
import type {
  ActiveClaimInput,
  ClaimRecipientsInput,
  ConvocationRecipientRecord,
  ConvocationRecord,
  CreateConvocationInput,
  CreatedConvocation,
  SessionConvocationRepository,
} from '../../domain/ports/session-convocation-repository.js';
import { formatUtcDateToIso, parseIsoDateToUtc } from './prisma-session-mapper.js';

function mapConvocation(row: PrismaConvocationRow): ConvocationRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind,
    message: row.message,
    snapshot: {
      sessionDate: formatUtcDateToIso(row.snapshotDate),
      startTime: row.snapshotStartTime,
      modality: row.snapshotModality,
      meetingUrl: row.snapshotMeetingUrl,
    },
    withoutEmailCount: row.withoutEmailCount,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function mapRecipient(row: PrismaRecipientRow): ConvocationRecipientRecord {
  return {
    id: row.id,
    convocationId: row.convocationId,
    listMemberId: row.listMemberId,
    email: row.email,
    fullName: row.fullName,
    status: row.status,
    failureReason: row.failureReason as ConvocationFailureReason | null,
    sentAt: row.sentAt,
    attemptCount: row.attemptCount,
    claimedAt: row.claimedAt,
  };
}

export class PrismaSessionConvocationRepository implements SessionConvocationRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(input: CreateConvocationInput): Promise<CreatedConvocation> {
    const db = this.dbProvider.get();
    const convocationRow = await db.sessionConvocation.create({
      data: {
        id: input.id ?? randomUUID(),
        sessionId: input.sessionId,
        kind: input.kind,
        message: input.message,
        snapshotDate: parseIsoDateToUtc(input.snapshot.sessionDate),
        snapshotStartTime: input.snapshot.startTime,
        snapshotModality: input.snapshot.modality,
        snapshotMeetingUrl: input.snapshot.meetingUrl,
        withoutEmailCount: input.withoutEmailCount,
        createdBy: input.createdBy,
        createdAt: input.now,
      },
    });

    const recipientRows =
      input.recipients.length === 0
        ? []
        : await db.sessionConvocationRecipient.createManyAndReturn({
            data: input.recipients.map((recipient) => ({
              convocationId: convocationRow.id,
              listMemberId: recipient.listMemberId,
              email: recipient.email,
              fullName: recipient.fullName,
              status: 'PENDING' as const,
              attemptCount: 1,
              claimedAt: input.now,
              updatedAt: input.now,
            })),
          });

    return {
      convocation: mapConvocation(convocationRow),
      recipients: recipientRows.map(mapRecipient),
    };
  }

  async findLatestBySession(sessionId: string): Promise<ConvocationRecord | null> {
    const row = await this.dbProvider.get().sessionConvocation.findFirst({
      where: { sessionId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return row ? mapConvocation(row) : null;
  }

  async listRecipients(convocationId: string): Promise<readonly ConvocationRecipientRecord[]> {
    const rows = await this.dbProvider.get().sessionConvocationRecipient.findMany({
      where: { convocationId },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    return rows.map(mapRecipient);
  }

  async claimRecipients(
    input: ClaimRecipientsInput,
  ): Promise<readonly ConvocationRecipientRecord[]> {
    const threshold = new Date(input.now.getTime() - input.leaseMs);
    const ids = await this.dbProvider.get().$queryRaw<{ id: string }[]>`
      UPDATE "session_convocation_recipients"
      SET "status" = 'PENDING',
          "failureReason" = NULL,
          "claimedAt" = ${input.now},
          "attemptCount" = "attemptCount" + 1,
          "updatedAt" = ${input.now}
      WHERE "convocationId" = ${input.convocationId}
        AND "status" IN ('PENDING', 'FAILED')
        AND ("claimedAt" IS NULL OR "claimedAt" < ${threshold})
      RETURNING "id"`;

    if (ids.length === 0) {
      return [];
    }
    const rows = await this.dbProvider.get().sessionConvocationRecipient.findMany({
      where: { id: { in: ids.map((row) => row.id) } },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    return rows.map(mapRecipient);
  }

  async markSent(recipientId: string, sentAt: Date): Promise<boolean> {
    const result = await this.dbProvider.get().sessionConvocationRecipient.updateMany({
      where: { id: recipientId, status: 'PENDING' },
      data: { status: 'SENT', sentAt, failureReason: null, claimedAt: null },
    });
    return result.count === 1;
  }

  async markFailed(recipientId: string, reason: ConvocationFailureReason): Promise<boolean> {
    const result = await this.dbProvider.get().sessionConvocationRecipient.updateMany({
      where: { id: recipientId, status: 'PENDING' },
      data: { status: 'FAILED', failureReason: reason, claimedAt: null },
    });
    return result.count === 1;
  }

  async hasActiveClaim(input: ActiveClaimInput): Promise<boolean> {
    const threshold = new Date(input.now.getTime() - input.leaseMs);
    const count = await this.dbProvider.get().sessionConvocationRecipient.count({
      where: {
        convocationId: input.convocationId,
        status: 'PENDING',
        claimedAt: { gte: threshold },
      },
    });
    return count > 0;
  }
}
