import type {
  CourseMeasurement,
  CourseMeasurementStatus,
  CriterionScore,
  NotEvaluatedReason,
  PrismaClient,
  StudentRecord,
  StudentRecordStatus,
} from '../../shared/prisma/generated/client.js';
import { createCourseOfferingFixture } from './course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from './instruments.js';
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

export interface CriterionScoreFixtureOptions {
  readonly recordId?: string;
  readonly criterionId?: string;
  readonly levelId?: string;
  readonly score?: number;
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
 * Crea un `CriterionScore` en BD reutilizando registro, criterio y nivel ficticios.
 */
export async function createCriterionScoreFixture(
  prisma: PrismaClient,
  options: CriterionScoreFixtureOptions = {},
): Promise<CriterionScore> {
  const recordId = options.recordId ?? (await createStudentRecordFixture(prisma)).id;
  let criterionId = options.criterionId;
  let levelId = options.levelId;
  let score = options.score;

  if (!levelId) {
    const resolvedCriterionId = criterionId ?? (await createInstrumentCriterionFixture(prisma)).id;
    const level = await createCriterionLevelFixture(prisma, {
      criterionId: resolvedCriterionId,
      score: score ?? 14,
    });
    criterionId = resolvedCriterionId;
    levelId = level.id;
    score = score ?? level.score;
  } else {
    const level = await prisma.criterionLevel.findUniqueOrThrow({ where: { id: levelId } });
    criterionId = criterionId ?? level.criterionId;
    score = score ?? level.score;
  }

  return prisma.criterionScore.create({
    data: {
      recordId,
      criterionId,
      levelId,
      score,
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

/**
 * Crea un `CriterionScore` en BD reutilizando registro, criterio y nivel ficticios.
 */
export async function createCriterionScoreFixture(
  prisma: PrismaClient,
  options: CriterionScoreFixtureOptions = {},
): Promise<CriterionScore> {
  const recordId = options.recordId ?? (await createStudentRecordFixture(prisma)).id;
  let criterionId = options.criterionId;
  let levelId = options.levelId;
  let score = options.score;

  if (!levelId) {
    const resolvedCriterionId = criterionId ?? (await createInstrumentCriterionFixture(prisma)).id;
    const level = await createCriterionLevelFixture(prisma, {
      criterionId: resolvedCriterionId,
      score: score ?? 14,
    });
    criterionId = resolvedCriterionId;
    levelId = level.id;
    score = score ?? level.score;
  } else {
    const level = await prisma.criterionLevel.findUniqueOrThrow({ where: { id: levelId } });
    criterionId = criterionId ?? level.criterionId;
    score = score ?? level.score;
  }

  return prisma.criterionScore.create({
    data: {
      recordId,
      criterionId,
      levelId,
      score,
    },
  });
}
