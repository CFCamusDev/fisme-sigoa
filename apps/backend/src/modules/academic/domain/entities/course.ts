export interface Course {
  readonly id: string;
  readonly studyPlanId: string;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
  readonly credits: number;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
