import { InvitationInvalidTransitionError } from '../errors/invitation-invalid-transition-error.js';

export const INVITATION_STATUSES = ['PENDING', 'SENT', 'ANSWERED', 'EXPIRED', 'REVOKED'] as const;

export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const RESENDABLE_INVITATION_STATUSES: readonly InvitationStatus[] = [
  'PENDING',
  'SENT',
  'EXPIRED',
];

const ALLOWED_TRANSITIONS: Record<InvitationStatus, readonly InvitationStatus[]> = {
  PENDING: ['SENT', 'REVOKED', 'EXPIRED'],
  SENT: ['ANSWERED', 'REVOKED', 'EXPIRED'],
  EXPIRED: ['PENDING'],
  ANSWERED: [],
  REVOKED: [],
};

/**
 * Checks whether an invitation can transition between two statuses.
 */
export function canTransition(from: InvitationStatus, to: InvitationStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Asserts a valid invitation status transition, throwing a conflict error otherwise.
 */
export function assertInvitationTransition(from: InvitationStatus, to: InvitationStatus): void {
  if (!canTransition(from, to)) {
    throw new InvitationInvalidTransitionError(from, to);
  }
}

/**
 * Returns true if the invitation status allows resending with a new token.
 */
export function isResendable(status: InvitationStatus): boolean {
  return RESENDABLE_INVITATION_STATUSES.includes(status);
}

/**
 * Derives the effective status on read, marking overdue active invitations as EXPIRED.
 */
export function effectiveStatus(
  status: InvitationStatus,
  expiresAt: Date,
  now: Date = new Date(),
): InvitationStatus {
  if ((status === 'PENDING' || status === 'SENT') && expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  return status;
}
