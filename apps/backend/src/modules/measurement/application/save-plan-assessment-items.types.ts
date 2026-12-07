import type { MeasurementType } from '../domain/entities/plan-assessment-item.js';
import type { PlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface SavePlanAssessmentItemInput {
  readonly measurementType: MeasurementType;
  readonly focus: string;
  readonly weight?: number | null;
  readonly method: string;
  readonly courseIds: readonly string[];
  readonly evidence: string;
  readonly responsible: string;
  readonly frequency: string;
  readonly target?: number | null;
}

export interface SavePlanAssessmentItemsCommand {
  readonly actorId: string;
  readonly planId: string;
  readonly attributeId: string;
  readonly items: readonly SavePlanAssessmentItemInput[];
  readonly ip?: string | null;
}

export interface SavePlanAssessmentItemsResult {
  readonly view: PlanAssessmentViewDto;
  readonly changed: boolean;
}
