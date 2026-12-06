import type { EnrollmentStatus, SuggestedNotEvaluatedReason } from '../entities/enrollment.js';

export interface EnrollmentStatusTransition {
  readonly changed: boolean;
  readonly nextStatus: EnrollmentStatus;
}

/**
 * Derives the suggested "not evaluated" reason for direct measurement from the enrollment status.
 */
export function suggestedNotEvaluatedReason(
  status: EnrollmentStatus,
): SuggestedNotEvaluatedReason | null {
  return status === 'DISABLED' ? 'DISABLED' : null;
}

/**
 * Resolves a status transition between ACTIVE and DISABLED; same status is idempotent (no change).
 */
export function resolveEnrollmentStatusTransition(
  current: EnrollmentStatus,
  next: EnrollmentStatus,
): EnrollmentStatusTransition {
  return {
    changed: current !== next,
    nextStatus: next,
  };
}
