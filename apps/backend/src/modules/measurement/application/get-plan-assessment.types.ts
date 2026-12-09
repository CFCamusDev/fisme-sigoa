import type { PlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface GetPlanAssessmentQuery {
  readonly actorId: string;
  readonly executionId: string;
}

export interface GetPlanAssessmentResult {
  readonly view: PlanAssessmentViewDto;
}
