export interface CriterionLevel {
  readonly id: string;
  readonly criterionId: string;
  readonly order: number;
  readonly label: string;
  readonly descriptor: string;
  readonly score: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
