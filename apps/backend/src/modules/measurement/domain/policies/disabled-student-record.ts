import type { StudentRecord } from '../entities/student-record.js';
import type { MeasurementEnrollmentStatus } from '../ports/measurement-roster-reader.js';

/**
 * Derives the effective student record when the student's enrollment is DISABLED,
 * treating PENDING or EVALUATED records as NOT_EVALUATED with reason DISABLED.
 */
export function resolveDisabledRecord(
  record: StudentRecord,
  enrollmentStatus: MeasurementEnrollmentStatus | null | undefined,
): StudentRecord {
  if (enrollmentStatus !== 'DISABLED' || record.status === 'NOT_EVALUATED') {
    return record;
  }

  return {
    ...record,
    status: 'NOT_EVALUATED',
    notEvaluatedReason: 'DISABLED',
    notEvaluatedDetail: null,
  };
}
