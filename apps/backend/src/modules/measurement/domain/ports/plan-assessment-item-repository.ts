import type { MeasurementType, PlanAssessmentItem } from '../entities/plan-assessment-item.js';
import type { NormalizedPlanAssessmentItem } from '../policies/plan-assessment-item-changes.js';

export interface ApplyAttributeChangesInput {
  readonly planId: string;
  readonly attributeId: string;
  readonly toUpsert: readonly NormalizedPlanAssessmentItem[];
  readonly toDeleteTypes: readonly MeasurementType[];
  readonly actorId: string;
}

export interface PlanAssessmentItemRepository {
  listByPlan(planId: string): Promise<readonly PlanAssessmentItem[]>;
  applyAttributeChanges(input: ApplyAttributeChangesInput): Promise<void>;
}
