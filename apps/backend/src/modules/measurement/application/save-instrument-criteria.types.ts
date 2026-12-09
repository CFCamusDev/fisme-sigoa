import type { InstrumentDto } from '@sigoa/shared';
import type { SaveCriterionInput } from '../domain/policies/plan-instrument-criteria-changes.js';

export interface SaveInstrumentCriteriaCommand {
  readonly actorId: string;
  readonly instrumentId: string;
  readonly criteria: readonly SaveCriterionInput[];
  readonly ip?: string | null;
}

export interface SaveInstrumentCriteriaResult {
  readonly instrument: InstrumentDto;
  readonly changed: boolean;
}
