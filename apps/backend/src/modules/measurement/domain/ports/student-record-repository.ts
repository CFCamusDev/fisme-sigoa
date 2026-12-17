import type { StudentRecord, StudentRecordStatus } from '../entities/student-record.js';
import type { NotEvaluatedReason } from '../value-objects/not-evaluated-reason.js';

export interface CreateMissingStudentRecordsInput {
  readonly measurementId: string;
  readonly studentIds: readonly string[];
  readonly disabledStudentIds?: readonly string[];
  readonly actorId: string;
}

export interface UpdateStudentRecordInput {
  readonly status: StudentRecordStatus;
  readonly notEvaluatedReason: NotEvaluatedReason | null;
  readonly notEvaluatedDetail: string | null;
  readonly teacherComment: string | null;
  readonly updatedBy: string;
}

export interface StudentRecordRepository {
  createMissing(input: CreateMissingStudentRecordsInput): Promise<number>;
  listByMeasurement(measurementId: string): Promise<readonly StudentRecord[]>;
  findByMeasurementAndStudent(input: {
    measurementId: string;
    studentId: string;
  }): Promise<StudentRecord | null>;
  findByMeasurementAndStudentForUpdate(input: {
    measurementId: string;
    studentId: string;
  }): Promise<StudentRecord | null>;
  update(id: string, input: UpdateStudentRecordInput): Promise<StudentRecord | null>;
}
