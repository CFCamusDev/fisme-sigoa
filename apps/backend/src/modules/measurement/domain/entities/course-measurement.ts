export type CourseMeasurementStatus = 'IN_PROGRESS' | 'SENT' | 'REVIEWED';

export interface CourseMeasurement {
  readonly id: string;
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly status: CourseMeasurementStatus;
  /** Observaciones de la última devolución; nulas tras un nuevo envío (RF-059). */
  readonly observations: string | null;
  /** Snapshot de parámetros guardado al pasar a Revisada (RS-054). */
  readonly parametersUsed: Readonly<Record<string, number>> | null;
  readonly submittedAt: Date | null;
  readonly reviewedAt: Date | null;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
