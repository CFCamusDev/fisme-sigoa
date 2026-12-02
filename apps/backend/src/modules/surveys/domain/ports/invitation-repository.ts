import type { Invitation } from '../entities/invitation.js';
import type { InvitationStatus } from '../policies/invitation-status.js';

export interface CreateInvitationItem {
  readonly id?: string;
  readonly surveyId: string;
  readonly listMemberId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly createdBy: string;
  readonly createdAt?: Date;
}

export interface RotateInvitationTokenInput {
  readonly id: string;
  readonly expectedTokenHash: string;
  readonly allowedStatuses: readonly InvitationStatus[];
  readonly newTokenHash: string;
  readonly newExpiresAt: Date;
  readonly now: Date;
}

export interface InvitationRepository {
  createMany(items: readonly CreateInvitationItem[]): Promise<readonly Invitation[]>;
  findById(id: string): Promise<Invitation | null>;
  findBySurvey(surveyId: string): Promise<readonly Invitation[]>;
  rotateToken(input: RotateInvitationTokenInput): Promise<Invitation | null>;
  markSent(tokenHash: string, sentAt: Date): Promise<boolean>;
  revokeById(id: string, at: Date, actorId: string): Promise<Invitation | null>;
  expireOverdue(now: Date): Promise<number>;
  revokeActiveBySurvey(surveyId: string, at: Date, actorId?: string): Promise<number>;
}
