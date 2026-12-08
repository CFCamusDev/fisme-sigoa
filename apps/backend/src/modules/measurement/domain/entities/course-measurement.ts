export type CourseMeasurementStatus = 'IN_PROGRESS' | 'SENT' | 'REVIEWED';

export interface CourseMeasurement {
  readonly id: string;
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly status: CourseMeasurementStatus;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
