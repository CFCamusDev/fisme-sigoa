import type { StudentRecord as PrismaStudentRecordRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { StudentRecord } from '../../domain/entities/student-record.js';
import type {
  CreateMissingStudentRecordsInput,
  StudentRecordRepository,
  UpdateStudentRecordInput,
} from '../../domain/ports/student-record-repository.js';
import { mapPrismaStudentRecordRowToDomain } from './prisma-student-record-mapper.js';

export class PrismaStudentRecordRepository implements StudentRecordRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createMissing(input: CreateMissingStudentRecordsInput): Promise<number> {
    if (input.studentIds.length === 0) {
      return 0;
    }

    const disabledSet = new Set(input.disabledStudentIds ?? []);
    const result = await this.dbProvider.get().studentRecord.createMany({
      data: input.studentIds.map((studentId) => {
        const isDisabled = disabledSet.has(studentId);
        return {
          measurementId: input.measurementId,
          studentId,
          status: isDisabled ? 'NOT_EVALUATED' : 'PENDING',
          notEvaluatedReason: isDisabled ? 'DISABLED' : null,
          notEvaluatedDetail: null,
          teacherComment: null,
          createdBy: input.actorId,
          updatedBy: null,
        };
      }),
      skipDuplicates: true,
    });

    return result.count;
  }

  async listByMeasurement(measurementId: string): Promise<readonly StudentRecord[]> {
    const rows = await this.dbProvider.get().studentRecord.findMany({
      where: { measurementId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return rows.map(mapPrismaStudentRecordRowToDomain);
  }

  async findByMeasurementAndStudent(input: {
    measurementId: string;
    studentId: string;
  }): Promise<StudentRecord | null> {
    const row = await this.dbProvider.get().studentRecord.findUnique({
      where: {
        measurementId_studentId: {
          measurementId: input.measurementId,
          studentId: input.studentId,
        },
      },
    });

    return row ? mapPrismaStudentRecordRowToDomain(row) : null;
  }

  async findByMeasurementAndStudentForUpdate(input: {
    measurementId: string;
    studentId: string;
  }): Promise<StudentRecord | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaStudentRecordRow[]>`
      SELECT
        "id",
        "measurementId",
        "studentId",
        "status",
        "notEvaluatedReason",
        "notEvaluatedDetail",
        "teacherComment",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "student_records"
      WHERE "measurementId" = ${input.measurementId}
        AND "studentId" = ${input.studentId}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapPrismaStudentRecordRowToDomain(row) : null;
  }

  async update(id: string, input: UpdateStudentRecordInput): Promise<StudentRecord | null> {
    const now = new Date();
    const rows = await this.dbProvider.get().$queryRaw<PrismaStudentRecordRow[]>`
      UPDATE "student_records"
      SET
        "status" = ${input.status}::"StudentRecordStatus",
        "notEvaluatedReason" = ${input.notEvaluatedReason}::"NotEvaluatedReason",
        "notEvaluatedDetail" = ${input.notEvaluatedDetail},
        "teacherComment" = ${input.teacherComment},
        "updatedBy" = ${input.updatedBy},
        "updatedAt" = ${now}
      WHERE "id" = ${id}
      RETURNING
        "id",
        "measurementId",
        "studentId",
        "status",
        "notEvaluatedReason",
        "notEvaluatedDetail",
        "teacherComment",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
    `;

    const row = rows[0];
    return row ? mapPrismaStudentRecordRowToDomain(row) : null;
  }
}
