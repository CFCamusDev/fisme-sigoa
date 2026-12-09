import type { InstrumentCriterion } from '../entities/instrument-criterion.js';

export interface UpsertInstrumentCriterionInput {
  readonly id: string;
  readonly order: number;
  readonly description: string;
}

export interface ApplyInstrumentCriterionChangesInput {
  readonly instrumentId: string;
  readonly upserts: readonly UpsertInstrumentCriterionInput[];
  readonly deleteIds: readonly string[];
}

export interface InstrumentCriterionRepository {
  listByInstrument(instrumentId: string): Promise<readonly InstrumentCriterion[]>;
  applyChanges(
    input: ApplyInstrumentCriterionChangesInput,
  ): Promise<readonly InstrumentCriterion[]>;
}
