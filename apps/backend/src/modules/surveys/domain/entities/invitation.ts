import type { InvitationStatus } from '../policies/invitation-status.js';

export interface Invitation {
  readonly id: string;
  readonly surveyId: string;
  readonly listMemberId: string;
  readonly tokenHash: string;
  readonly status: InvitationStatus;
  readonly expiresAt: Date;
  readonly sentAt: Date | null;
  readonly sendCount: number;
  readonly answeredAt: Date | null;
  readonly revokedAt: Date | null;
  readonly revokedBy: string | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
