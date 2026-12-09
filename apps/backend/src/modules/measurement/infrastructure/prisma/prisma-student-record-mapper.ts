import type { StudentRecord as PrismaStudentRecordRow } from '../../../../shared/prisma/generated/client.js';
import type { StudentRecord, StudentRecordStatus } from '../../domain/entities/student-record.js';
import type { NotEvaluatedReason } from '../../domain/value-objects/not-evaluated-reason.js';

export function mapPrismaStudentRecordRowToDomain(row: PrismaStudentRecordRow): StudentRecord {
  return {
    id: row.id,
    measurementId: row.measurementId,
    studentId: row.studentId,
    status: row.status as StudentRecordStatus,
    notEvaluatedReason: (row.notEvaluatedReason as NotEvaluatedReason | null) ?? null,
    notEvaluatedDetail: row.notEvaluatedDetail ?? null,
    teacherComment: row.teacherComment ?? null,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
