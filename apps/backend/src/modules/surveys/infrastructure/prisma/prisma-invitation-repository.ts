import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Invitation } from '../../domain/entities/invitation.js';
import type {
  CreateInvitationItem,
  InvitationRepository,
  RotateInvitationTokenInput,
} from '../../domain/ports/invitation-repository.js';
import { mapPrismaInvitationRowToDomain } from './prisma-invitation-mapper.js';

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
}
