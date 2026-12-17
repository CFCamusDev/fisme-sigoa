import type { InvitationDto } from '@sigoa/shared';
import type { Invitation } from '../domain/entities/invitation.js';
import { effectiveStatus } from '../domain/policies/invitation-status.js';

export function buildInvitationDto(
  invitation: Invitation,
  fullName: string,
  now: Date = new Date(),
  responseSubmittedAt: Date | null = null,
): InvitationDto {
  const effectiveAnsweredAt = invitation.answeredAt ?? responseSubmittedAt;

  return {
    id: invitation.id,
    surveyId: invitation.surveyId,
    listMemberId: invitation.listMemberId,
    fullName,
    status: effectiveStatus(invitation.status, invitation.expiresAt, now),
    expiresAt: invitation.expiresAt.toISOString(),
    sentAt: invitation.sentAt ? invitation.sentAt.toISOString() : null,
    sendCount: invitation.sendCount,
    answeredAt: effectiveAnsweredAt ? effectiveAnsweredAt.toISOString() : null,
    revokedAt: invitation.revokedAt ? invitation.revokedAt.toISOString() : null,
  };
}
