import type { Indicator, IndicatorCalculationMode } from '../entities/indicator.js';

export interface UpsertIndicatorInput {
  readonly id: string;
  readonly code: string;
  readonly attributeId: string;
  readonly calculationMode: IndicatorCalculationMode;
}

export interface ApplyIndicatorChangesInput {
  readonly instrumentId: string;
  readonly upserts: readonly UpsertIndicatorInput[];
  readonly deleteIds: readonly string[];
}

export interface IndicatorRepository {
  listByInstrument(instrumentId: string): Promise<readonly Indicator[]>;
  applyChanges(input: ApplyIndicatorChangesInput): Promise<readonly Indicator[]>;
}
