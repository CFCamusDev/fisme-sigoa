export type MeasurementType = 'DIRECT' | 'INDIRECT';

export interface PlanAssessmentItemCourse {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface PlanAssessmentItem {
  readonly id: string;
  readonly planId: string;
  readonly attributeId: string;
  readonly measurementType: MeasurementType;
  readonly focus: string;
  readonly weight: number;
  readonly method: string;
  readonly courses: readonly PlanAssessmentItemCourse[];
  readonly evidence: string;
  readonly responsible: string;
  readonly frequency: string;
  readonly target: number;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
