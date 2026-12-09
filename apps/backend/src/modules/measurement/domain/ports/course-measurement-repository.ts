import type { CourseMeasurement, CourseMeasurementStatus } from '../entities/course-measurement.js';

export interface CreateIfAbsentCourseMeasurementInput {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly actorId: string;
}

export interface CreateIfAbsentCourseMeasurementResult {
  readonly measurement: CourseMeasurement;
  readonly created: boolean;
}

export interface TransitionCourseMeasurementInput {
  readonly id: string;
  readonly from: CourseMeasurementStatus;
  readonly to: CourseMeasurementStatus;
  readonly actorId: string;
  /** Si se omite, el campo no cambia. */
  readonly observations?: string | null;
  readonly parametersUsed?: Readonly<Record<string, number>> | null;
  readonly submittedAt?: Date | null;
  readonly reviewedAt?: Date | null;
}

export interface PendingReviewMeasurement {
  readonly id: string;
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly courseName: string;
  readonly semesterCode: string;
  readonly instrumentTitle: string;
  readonly instrumentVersion: number;
  readonly submittedAt: Date;
}

export interface PaginatedPendingReviewMeasurements {
  readonly items: readonly PendingReviewMeasurement[];
  readonly total: number;
}

export interface CourseMeasurementRepository {
  createIfAbsent(
    input: CreateIfAbsentCourseMeasurementInput,
  ): Promise<CreateIfAbsentCourseMeasurementResult>;
  findById(id: string): Promise<CourseMeasurement | null>;
  findByIdForUpdate(id: string): Promise<CourseMeasurement | null>;
  findByOfferingAndInstrument(input: {
    courseOfferingId: string;
    instrumentId: string;
  }): Promise<CourseMeasurement | null>;
  hasMeasurementForInstrument(instrumentId: string): Promise<boolean>;
  /**
   * Cambia el estado solo si sigue siendo `from` (actualización condicional, RS-020).
   * Lanza `MeasurementInvalidTransitionError` si otra ejecución ya lo cambió.
   */
  transition(input: TransitionCourseMeasurementInput): Promise<CourseMeasurement>;
  listPendingReview(input: {
    page: number;
    pageSize: number;
  }): Promise<PaginatedPendingReviewMeasurements>;
}
