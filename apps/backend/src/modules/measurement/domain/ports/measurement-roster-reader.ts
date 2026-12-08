export type MeasurementEnrollmentStatus = 'ACTIVE' | 'DISABLED';

export interface MeasurementRosterEnrollment {
  readonly studentId: string;
  readonly enrollmentStatus: MeasurementEnrollmentStatus;
}

export interface MeasurementRosterReader {
  listEnrollments(courseOfferingId: string): Promise<readonly MeasurementRosterEnrollment[]>;
}
