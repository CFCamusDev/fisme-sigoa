export interface InstrumentCriterion {
  readonly id: string;
  readonly instrumentId: string;
  readonly order: number;
  readonly description: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
