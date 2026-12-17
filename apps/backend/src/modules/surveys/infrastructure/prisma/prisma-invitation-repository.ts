import {
  Prisma,
  type Invitation as PrismaInvitationRow,
} from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Invitation } from '../../domain/entities/invitation.js';
import type {
  ConsumedInvitationResult,
  ConsumeInvitationInput,
  CreateInvitationItem,
  InvitationRepository,
  ListSurveyInvitationsInput,
  ListSurveyInvitationsPage,
  MarkInvitationAnsweredByMemberInput,
  RotateInvitationTokenInput,
} from '../../domain/ports/invitation-repository.js';
import { mapPrismaInvitationRowToDomain } from './prisma-invitation-mapper.js';

type ConsumedInvitationQueryRow = PrismaInvitationRow & { previousStatus: 'PENDING' | 'SENT' };

export class PrismaInvitationRepository implements InvitationRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createMany(items: readonly CreateInvitationItem[]): Promise<readonly Invitation[]> {
    if (items.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().invitation.createManyAndReturn({
      data: items.map((item) => ({
        ...(item.id !== undefined ? { id: item.id } : {}),
        surveyId: item.surveyId,
        listMemberId: item.listMemberId,
        tokenHash: item.tokenHash,
        status: 'PENDING' as const,
        expiresAt: item.expiresAt,
        createdBy: item.createdBy,
        ...(item.createdAt !== undefined
          ? { createdAt: item.createdAt, updatedAt: item.createdAt }
          : {}),
      })),
      skipDuplicates: true,
    });

    return rows.map(mapPrismaInvitationRowToDomain);
  }

  async findById(id: string): Promise<Invitation | null> {
    const row = await this.dbProvider.get().invitation.findUnique({
      where: { id },
    });
    return row ? mapPrismaInvitationRowToDomain(row) : null;
  }

  async findBySurvey(surveyId: string): Promise<readonly Invitation[]> {
    const rows = await this.dbProvider.get().invitation.findMany({
      where: { surveyId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(mapPrismaInvitationRowToDomain);
  }

  async listPage(input: ListSurveyInvitationsInput): Promise<ListSurveyInvitationsPage> {
    const where: Prisma.InvitationWhereInput = { surveyId: input.surveyId };

    if (input.status === 'EXPIRED') {
      where.OR = [
        { status: 'EXPIRED' },
        { status: { in: ['PENDING', 'SENT'] }, expiresAt: { lte: input.now } },
      ];
    } else if (input.status === 'PENDING' || input.status === 'SENT') {
      where.status = input.status;
      where.expiresAt = { gt: input.now };
    } else if (input.status !== undefined) {
      where.status = input.status;
    }

    const db = this.dbProvider.get();
    const [rows, total] = await Promise.all([
      db.invitation.findMany({
        where,
        include: { listMember: { select: { fullName: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
      db.invitation.count({ where }),
    ]);

    const submittedAtByMember = new Map<string, Date>();
    if (rows.length > 0) {
      const responses = await db.surveyResponse.findMany({
        where: {
          surveyId: input.surveyId,
          listMemberId: { in: rows.map((row) => row.listMemberId) },
        },
        select: { listMemberId: true, submittedAt: true },
      });
      for (const response of responses) {
        submittedAtByMember.set(response.listMemberId, response.submittedAt);
      }
    }

    return {
      items: rows.map((row) => ({
        invitation: mapPrismaInvitationRowToDomain(row),
        fullName: row.listMember.fullName,
        responseSubmittedAt: submittedAtByMember.get(row.listMemberId) ?? null,
      })),
      total,
    };
  }

  async findRespondedMemberIds(surveyId: string): Promise<ReadonlySet<string>> {
    const rows = await this.dbProvider.get().surveyResponse.findMany({
      where: { surveyId },
      select: { listMemberId: true },
    });
    return new Set(rows.map((row) => row.listMemberId));
  }

  async rotateToken(input: RotateInvitationTokenInput): Promise<Invitation | null> {
    const updated = await this.dbProvider.get().invitation.updateMany({
      where: {
        id: input.id,
        tokenHash: input.expectedTokenHash,
        status: { in: [...input.allowedStatuses] },
      },
      data: {
        tokenHash: input.newTokenHash,
        status: 'PENDING',
        expiresAt: input.newExpiresAt,
        sentAt: null,
        updatedAt: input.now,
      },
    });

    if (updated.count !== 1) {
      return null;
    }

    return await this.findById(input.id);
  }

  async markSent(tokenHash: string, sentAt: Date): Promise<boolean> {
    const updated = await this.dbProvider.get().invitation.updateMany({
      where: {
        tokenHash,
        status: 'PENDING',
      },
      data: {
        status: 'SENT',
        sentAt,
        sendCount: { increment: 1 },
        updatedAt: sentAt,
      },
    });

    return updated.count === 1;
  }

  async revokeById(id: string, at: Date, actorId: string): Promise<Invitation | null> {
    const updated = await this.dbProvider.get().invitation.updateMany({
      where: {
        id,
        status: { in: ['PENDING', 'SENT'] },
      },
      data: {
        status: 'REVOKED',
        revokedAt: at,
        revokedBy: actorId,
        updatedAt: at,
      },
    });

    if (updated.count !== 1) {
      return null;
    }

    return await this.findById(id);
  }

  async expireOverdue(now: Date): Promise<number> {
    const updated = await this.dbProvider.get().invitation.updateMany({
      where: {
        status: { in: ['PENDING', 'SENT'] },
        expiresAt: { lte: now },
      },
      data: {
        status: 'EXPIRED',
        updatedAt: now,
      },
    });

    return updated.count;
  }

  async revokeActiveBySurvey(surveyId: string, at: Date, actorId?: string): Promise<number> {
    const updated = await this.dbProvider.get().invitation.updateMany({
      where: {
        surveyId,
        status: { in: ['PENDING', 'SENT'] },
      },
      data: {
        status: 'REVOKED',
        revokedAt: at,
        revokedBy: actorId ?? null,
        updatedAt: at,
      },
    });

    return updated.count;
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const row = await this.dbProvider.get().invitation.findUnique({
      where: { tokenHash },
    });
    return row ? mapPrismaInvitationRowToDomain(row) : null;
  }

  async consumeByTokenHash(
    input: ConsumeInvitationInput,
  ): Promise<ConsumedInvitationResult | null> {
    return this.consumeMatching(Prisma.sql`"tokenHash" = ${input.tokenHash}`, input.now);
  }

  async markAnsweredByMember(
    input: MarkInvitationAnsweredByMemberInput,
  ): Promise<ConsumedInvitationResult | null> {
    return this.consumeMatching(
      Prisma.sql`"surveyId" = ${input.surveyId} AND "listMemberId" = ${input.listMemberId}`,
      input.now,
    );
  }

  private async consumeMatching(
    predicate: Prisma.Sql,
    now: Date,
  ): Promise<ConsumedInvitationResult | null> {
    const rows = await this.dbProvider.get().$queryRaw<ConsumedInvitationQueryRow[]>`
      WITH target AS (
        SELECT "id", "status"
        FROM "invitations"
        WHERE ${predicate}
          AND "status" IN ('PENDING', 'SENT')
          AND "expiresAt" > ${now}
        FOR UPDATE
      )
      UPDATE "invitations" AS i
      SET
        "status" = 'ANSWERED',
        "answeredAt" = ${now},
        "updatedAt" = ${now}
      FROM target
      WHERE i."id" = target."id"
      RETURNING
        i."id",
        i."surveyId",
        i."listMemberId",
        i."tokenHash",
        i."status",
        i."expiresAt",
        i."sentAt",
        i."sendCount",
        i."answeredAt",
        i."revokedAt",
        i."revokedBy",
        i."createdBy",
        i."createdAt",
        i."updatedAt",
        target."status"::text AS "previousStatus"
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      invitation: mapPrismaInvitationRowToDomain(row),
      previousStatus: row.previousStatus,
    };
  }
}
