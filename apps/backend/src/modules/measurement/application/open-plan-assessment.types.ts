import type { PlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface OpenPlanAssessmentCommand {
  readonly actorId: string;
  readonly executionId: string;
  readonly ip?: string | null;
}

export interface OpenPlanAssessmentResult {
  readonly view: PlanAssessmentViewDto;
  readonly created: boolean;
}
