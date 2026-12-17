import type { SurveyParticipationCounts } from '../ports/survey-participation-summary-reader.js';
import { effectiveStatus, type InvitationStatus } from './invitation-status.js';

export interface ParticipationInvitationRecord {
  readonly listMemberId: string;
  readonly status: InvitationStatus;
  readonly expiresAt: Date;
}

export interface ComputeParticipationCountsInput {
  readonly invitations: readonly ParticipationInvitationRecord[];
  readonly respondedMemberIds: ReadonlySet<string>;
  readonly now: Date;
}

/**
 * Computes survey participation counts, excluding from pending/expired any
 * invitation whose member has already submitted a response (e.g. via session link).
 */
export function computeParticipationCounts(
  input: ComputeParticipationCountsInput,
): SurveyParticipationCounts {
  let invited = 0;
  let pending = 0;
  let expired = 0;

  for (const inv of input.invitations) {
    if (inv.status === 'REVOKED') {
      continue;
    }

    invited += 1;

    if (input.respondedMemberIds.has(inv.listMemberId)) {
      continue;
    }

    const derived = effectiveStatus(inv.status, inv.expiresAt, input.now);
    if (derived === 'PENDING' || derived === 'SENT') {
      pending += 1;
    } else if (derived === 'EXPIRED') {
      expired += 1;
    }
  }

  return {
    invited,
    answered: input.respondedMemberIds.size,
    pending,
    expired,
  };
}
