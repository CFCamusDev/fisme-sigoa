import type { NotEvaluatedReason } from '../value-objects/not-evaluated-reason.js';

export type StudentRecordStatus = 'PENDING' | 'EVALUATED' | 'NOT_EVALUATED';

export interface StudentRecord {
  readonly id: string;
  readonly measurementId: string;
  readonly studentId: string;
  readonly status: StudentRecordStatus;
  readonly notEvaluatedReason: NotEvaluatedReason | null;
  readonly notEvaluatedDetail: string | null;
  readonly teacherComment: string | null;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
