import type { IndicatorCriterion } from '../entities/indicator-criterion.js';

export interface ReplaceIndicatorCriteriaInput {
  readonly indicatorIds: readonly string[];
  readonly links: readonly IndicatorCriterion[];
}

export interface IndicatorCriterionRepository {
  listByInstrument(instrumentId: string): Promise<readonly IndicatorCriterion[]>;
  replaceForIndicators(
    input: ReplaceIndicatorCriteriaInput,
  ): Promise<readonly IndicatorCriterion[]>;
}
