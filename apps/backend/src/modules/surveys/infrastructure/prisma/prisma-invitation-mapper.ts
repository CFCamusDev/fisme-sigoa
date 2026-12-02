import type { Invitation as PrismaInvitationRow } from '../../../../shared/prisma/generated/client.js';
import type { Invitation } from '../../domain/entities/invitation.js';

export function mapPrismaInvitationRowToDomain(row: PrismaInvitationRow): Invitation {
  return {
    id: row.id,
    surveyId: row.surveyId,
    listMemberId: row.listMemberId,
    tokenHash: row.tokenHash,
    status: row.status,
    expiresAt: row.expiresAt,
    sentAt: row.sentAt,
    sendCount: row.sendCount,
    answeredAt: row.answeredAt,
    revokedAt: row.revokedAt,
    revokedBy: row.revokedBy,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
