import type {
  CourseMeasurement,
  CourseMeasurementStatus,
  NotEvaluatedReason,
  PrismaClient,
  StudentRecord,
  StudentRecordStatus,
} from '../../shared/prisma/generated/client.js';
import { createCourseOfferingFixture } from './course-offerings.js';
import { createInstrumentFixture } from './instruments.js';
import { createStudentFixture } from './students.js';

export interface CourseMeasurementFixtureOptions {
  readonly id?: string;
  readonly courseOfferingId?: string;
  readonly instrumentId?: string;
  readonly status?: CourseMeasurementStatus;
  readonly actorId?: string;
}

export interface StudentRecordFixtureOptions {
  readonly id?: string;
  readonly measurementId?: string;
  readonly studentId?: string;
  readonly status?: StudentRecordStatus;
  readonly notEvaluatedReason?: NotEvaluatedReason | null;
  readonly notEvaluatedDetail?: string | null;
  readonly teacherComment?: string | null;
  readonly actorId?: string;
}

/**
 * Crea una `CourseMeasurement` en BD reutilizando curso e instrumento ficticios.
 */
export async function createCourseMeasurementFixture(
  prisma: PrismaClient,
  options: CourseMeasurementFixtureOptions = {},
): Promise<CourseMeasurement> {
  const courseOfferingId =
    options.courseOfferingId ?? (await createCourseOfferingFixture(prisma)).courseOfferingId;
  const instrumentId =
    options.instrumentId ??
    (
      await createInstrumentFixture(prisma, {
        courseOfferingId,
        status: 'APPROVED',
      })
    ).id;

  return prisma.courseMeasurement.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      courseOfferingId,
      instrumentId,
      status: options.status ?? 'IN_PROGRESS',
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });
}

/**
 * Crea un `StudentRecord` en BD reutilizando medición y estudiante ficticios.
 */
export async function createStudentRecordFixture(
  prisma: PrismaClient,
  options: StudentRecordFixtureOptions = {},
): Promise<StudentRecord> {
  const measurementId = options.measurementId ?? (await createCourseMeasurementFixture(prisma)).id;
  const studentId = options.studentId ?? (await createStudentFixture(prisma)).studentId;

  return prisma.studentRecord.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      measurementId,
      studentId,
      status: options.status ?? 'PENDING',
      notEvaluatedReason: options.notEvaluatedReason ?? null,
      notEvaluatedDetail: options.notEvaluatedDetail ?? null,
      teacherComment: options.teacherComment ?? null,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });
}
