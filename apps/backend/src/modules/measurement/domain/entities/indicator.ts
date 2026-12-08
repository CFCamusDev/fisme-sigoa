export type IndicatorCalculationMode = 'SUM' | 'AVERAGE';

export interface Indicator {
  readonly id: string;
  readonly instrumentId: string;
  readonly attributeId: string;
  readonly code: string;
  readonly calculationMode: IndicatorCalculationMode;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
