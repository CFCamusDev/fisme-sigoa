import type { CriterionLevel } from '../entities/criterion-level.js';

export interface ReplaceCriterionLevelInput {
  readonly id: string;
  readonly criterionId: string;
  readonly order: number;
  readonly label: string;
  readonly descriptor: string;
  readonly score: number;
}

export interface ReplaceCriterionLevelsInput {
  readonly criterionIds: readonly string[];
  readonly levels: readonly ReplaceCriterionLevelInput[];
}

export interface CriterionLevelRepository {
  listByInstrument(instrumentId: string): Promise<readonly CriterionLevel[]>;
  replaceForCriteria(input: ReplaceCriterionLevelsInput): Promise<readonly CriterionLevel[]>;
}
