import type { Instrument, InstrumentType } from '../entities/instrument.js';

export interface CreateInstrumentInput {
  readonly courseOfferingId: string;
  readonly type: InstrumentType;
  readonly title: string;
  readonly version: number;
  readonly maxScore?: number;
  readonly sourceInstrumentId?: string | null;
  readonly createdBy: string;
}

export interface UpdateInstrumentMaxScoreInput {
  readonly id: string;
  readonly maxScore: number;
  readonly updatedBy: string;
}

export interface InstrumentRepository {
  findById(id: string): Promise<Instrument | null>;
  findByIdForUpdate(id: string): Promise<Instrument | null>;
  findMaxVersion(input: { courseOfferingId: string; title: string }): Promise<number>;
  create(input: CreateInstrumentInput): Promise<Instrument>;
  updateMaxScore(input: UpdateInstrumentMaxScoreInput): Promise<Instrument | null>;
}
