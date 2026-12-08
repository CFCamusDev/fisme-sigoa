import type { InstrumentObservation } from '../entities/instrument-observation.js';

export interface CreateInstrumentObservationInput {
  readonly instrumentId: string;
  readonly comment: string;
  readonly observedBy: string;
}

export interface InstrumentObservationRepository {
  create(input: CreateInstrumentObservationInput): Promise<InstrumentObservation>;
  findLatest(instrumentId: string): Promise<InstrumentObservation | null>;
}
