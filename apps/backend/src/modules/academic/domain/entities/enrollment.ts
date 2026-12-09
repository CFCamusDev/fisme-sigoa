import type { StudentSummary } from './student.js';

export type EnrollmentStatus = 'ACTIVE' | 'DISABLED';

export type SuggestedNotEvaluatedReason = 'DISABLED';

export interface Enrollment {
  readonly id: string;
  readonly courseOfferingId: string;
  readonly studentId: string;
  readonly status: EnrollmentStatus;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface EnrollmentView {
  readonly id: string;
  readonly courseOfferingId: string;
  readonly student: StudentSummary;
  readonly status: EnrollmentStatus;
  readonly suggestedNotEvaluatedReason: SuggestedNotEvaluatedReason | null;
  readonly updatedAt: Date;
}
