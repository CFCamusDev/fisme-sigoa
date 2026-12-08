export interface InstrumentObservation {
  readonly id: string;
  readonly instrumentId: string;
  readonly comment: string;
  readonly observedBy: string;
  readonly createdAt: Date;
}
