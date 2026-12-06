import type { StudyPlanStatus } from './study-plan-status.js';

export interface StudyPlan {
  readonly id: string;
  readonly programId: string;
  readonly curriculumNumber: number;
  readonly version: number;
  readonly status: StudyPlanStatus;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
