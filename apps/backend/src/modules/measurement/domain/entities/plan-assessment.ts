export type PlanAssessmentStatus = 'DRAFT' | 'APPROVED' | 'CLOSED';

export interface PlanAssessment {
  readonly id: string;
  readonly executionId: string;
  readonly semesterId: string;
  readonly catalogVersionId: string;
  readonly status: PlanAssessmentStatus;
  readonly approvedBy: string | null;
  readonly approvedAt: Date | null;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
