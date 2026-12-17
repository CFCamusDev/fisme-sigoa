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

export interface ListSurveyInvitationsInput {
  readonly surveyId: string;
  readonly page: number;
  readonly pageSize: number;
  readonly status?: InvitationStatus;
  readonly now: Date;
}

export interface InvitationListEntry {
  readonly invitation: Invitation;
  readonly fullName: string;
  readonly responseSubmittedAt?: Date | null;
}

export interface ListSurveyInvitationsPage {
  readonly items: readonly InvitationListEntry[];
  readonly total: number;
}

export interface ConsumeInvitationInput {
  readonly tokenHash: string;
  readonly now: Date;
}

export interface MarkInvitationAnsweredByMemberInput {
  readonly surveyId: string;
  readonly listMemberId: string;
  readonly now: Date;
}

export interface ConsumedInvitationResult {
  readonly invitation: Invitation;
  readonly previousStatus: 'PENDING' | 'SENT';
}

export interface InvitationRepository {
  createMany(items: readonly CreateInvitationItem[]): Promise<readonly Invitation[]>;
  findById(id: string): Promise<Invitation | null>;
  findByTokenHash(tokenHash: string): Promise<Invitation | null>;
  findBySurvey(surveyId: string): Promise<readonly Invitation[]>;
  findRespondedMemberIds(surveyId: string): Promise<ReadonlySet<string>>;
  listPage(input: ListSurveyInvitationsInput): Promise<ListSurveyInvitationsPage>;
  rotateToken(input: RotateInvitationTokenInput): Promise<Invitation | null>;
  markSent(tokenHash: string, sentAt: Date): Promise<boolean>;
  consumeByTokenHash(input: ConsumeInvitationInput): Promise<ConsumedInvitationResult | null>;
  markAnsweredByMember(
    input: MarkInvitationAnsweredByMemberInput,
  ): Promise<ConsumedInvitationResult | null>;
  revokeById(id: string, at: Date, actorId: string): Promise<Invitation | null>;
  expireOverdue(now: Date): Promise<number>;
  revokeActiveBySurvey(surveyId: string, at: Date, actorId?: string): Promise<number>;
}
