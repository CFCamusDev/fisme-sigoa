import type { PlanAssessmentDefaults } from '../value-objects/plan-assessment-weights.js';

export interface PlanAssessmentDefaultsReader {
  resolve(semesterCode: string): Promise<PlanAssessmentDefaults>;
}
