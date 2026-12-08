import type { CourseMeasurement } from '../entities/course-measurement.js';

export interface CreateIfAbsentCourseMeasurementInput {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly actorId: string;
}

export interface CreateIfAbsentCourseMeasurementResult {
  readonly measurement: CourseMeasurement;
  readonly created: boolean;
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
}
