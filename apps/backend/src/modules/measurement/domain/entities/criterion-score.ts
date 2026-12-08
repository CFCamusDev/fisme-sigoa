export interface CriterionScore {
  readonly recordId: string;
  readonly criterionId: string;
  readonly levelId: string;
  readonly score: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
