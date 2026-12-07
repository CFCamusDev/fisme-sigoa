import type { PlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface ApprovePlanAssessmentCommand {
  readonly actorId: string;
  readonly planId: string;
  readonly ip?: string | null;
}

export interface ApprovePlanAssessmentResult {
  readonly view: PlanAssessmentViewDto;
}
