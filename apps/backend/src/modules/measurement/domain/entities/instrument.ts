export type InstrumentType = 'RUBRIC' | 'CHECKLIST' | 'OBSERVATION_GUIDE';

export type InstrumentStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'RETURNED' | 'APPROVED' | 'OBSOLETE';

export interface Instrument {
  readonly id: string;
  readonly courseOfferingId: string | null;
  readonly exampleCode: string | null;
  readonly isExample: boolean;
  readonly type: InstrumentType;
  readonly title: string;
  readonly version: number;
  readonly status: InstrumentStatus;
  readonly maxScore: number;
  readonly sourceInstrumentId: string | null;
  readonly createdBy: string | null;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Determina si un instrumento corresponde a un ejemplo institucional sin curso asignado. */
export function isExampleInstrument(instrument: Pick<Instrument, 'courseOfferingId'>): boolean {
  return instrument.courseOfferingId === null;
}
