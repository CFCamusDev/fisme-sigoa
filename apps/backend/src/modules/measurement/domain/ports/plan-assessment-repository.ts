import type { PlanAssessment } from '../entities/plan-assessment.js';

export interface CreatePlanAssessmentInput {
  readonly executionId: string;
  readonly semesterId: string;
  readonly catalogVersionId: string;
  readonly createdBy: string;
}

export interface CreateIfAbsentPlanAssessmentResult {
  readonly plan: PlanAssessment;
  readonly created: boolean;
}

export interface ApprovePlanAssessmentInput {
  readonly id: string;
  readonly approvedBy: string;
  readonly approvedAt: Date;
}

export interface PlanAssessmentRepository {
  findById(id: string): Promise<PlanAssessment | null>;
  findByIdForUpdate(id: string): Promise<PlanAssessment | null>;
  findByExecution(executionId: string): Promise<PlanAssessment | null>;
  createIfAbsent(input: CreatePlanAssessmentInput): Promise<CreateIfAbsentPlanAssessmentResult>;
  approve(input: ApprovePlanAssessmentInput): Promise<PlanAssessment | null>;
}
