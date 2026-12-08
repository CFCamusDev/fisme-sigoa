export type MeasurementEnrollmentStatus = 'ACTIVE' | 'DISABLED';

export interface MeasurementRosterEnrollment {
  readonly studentId: string;
  readonly enrollmentStatus: MeasurementEnrollmentStatus;
}

export interface MeasurementStudentSummary {
  readonly id: string;
  readonly code: string;
  readonly fullName: string;
}

export interface MeasurementRosterReader {
  listEnrollments(courseOfferingId: string): Promise<readonly MeasurementRosterEnrollment[]>;
  listStudentSummaries(
    studentIds: readonly string[],
  ): Promise<readonly MeasurementStudentSummary[]>;
}
