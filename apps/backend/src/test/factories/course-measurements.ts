import { PARAMETER_DEFINITIONS, PARAMETER_KEYS } from '@sigoa/shared';
import { Prisma } from '../../shared/prisma/generated/client.js';
import type {
  CourseMeasurement,
  CourseMeasurementStatus,
  CriterionScore,
  NotEvaluatedReason,
  PrismaClient,
  StudentRecord,
  StudentRecordStatus,
} from '../../shared/prisma/generated/client.js';
import { createCourseFixture } from './courses.js';
import { createStudyPlanFixture } from './study-plans.js';
import { createCourseOfferingFixture } from './course-offerings.js';
import {
  createCriterionLevelFixture,
  createIndicatorFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from './instruments.js';
import { createSemesterFixture } from './semesters.js';
import { createEnrollmentFixture, createStudentFixture } from './students.js';

export interface CourseMeasurementFixtureOptions {
  readonly id?: string;
  readonly courseOfferingId?: string;
  readonly instrumentId?: string;
  readonly status?: CourseMeasurementStatus;
  readonly observations?: string | null;
  readonly submittedAt?: Date | null;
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
      observations: options.observations ?? null,
      submittedAt: options.submittedAt ?? null,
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
    let resolvedCriterionId = criterionId;
    if (!resolvedCriterionId) {
      const record = await prisma.studentRecord.findUniqueOrThrow({
        where: { id: recordId },
        include: { measurement: { select: { instrumentId: true } } },
      });
      resolvedCriterionId = (
        await createInstrumentCriterionFixture(prisma, {
          instrumentId: record.measurement.instrumentId,
        })
      ).id;
    }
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
 * Siembra el parámetro global `UMBRAL_LOGRADO` para pruebas de medición (HU-058).
 */
export async function seedMeasurementParameters(
  prisma: PrismaClient,
  threshold = 14,
): Promise<void> {
  await prisma.parameter.createMany({
    data: [
      {
        key: 'UMBRAL_LOGRADO',
        value: threshold,
        effectiveFromSemesterId: null,
        createdBy: 'SEED',
      },
    ],
    skipDuplicates: true,
  });
}

/**
 * Siembra todos los parámetros globales (necesarios para el snapshot de HU-059).
 */
export async function seedAllMeasurementParameters(
  prisma: PrismaClient,
  overrides: Readonly<Record<string, number>> = {},
): Promise<void> {
  await prisma.parameter.createMany({
    data: PARAMETER_KEYS.map((key) => ({
      key,
      value: overrides[key] ?? PARAMETER_DEFINITIONS[key].defaultValue,
      effectiveFromSemesterId: null,
      createdBy: 'SEED',
    })),
    skipDuplicates: true,
  });
}

export interface MeasurementScenarioOptions {
  readonly teacherId: string;
  readonly status?: CourseMeasurementStatus;
  readonly recordStatuses?: readonly StudentRecordStatus[];
  readonly observations?: string | null;
  readonly submittedAt?: Date | null;
  readonly semesterCode?: string;
}

export interface MeasurementScenario {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly semesterCode: string;
  readonly measurement: CourseMeasurement;
  readonly studentIds: readonly string[];
}

let scenarioSemesterCounter = 0;

/**
 * Crea un curso del semestre con su instrumento aprobado, una medición y un registro por
 * estudiante matriculado en el estado pedido (HU-059).
 */
export async function createMeasurementScenarioFixture(
  prisma: PrismaClient,
  options: MeasurementScenarioOptions,
): Promise<MeasurementScenario> {
  scenarioSemesterCounter += 1;
  const year = 2100 + scenarioSemesterCounter;
  const semester = await createSemesterFixture(prisma, {
    code: options.semesterCode ?? `${year}-I`,
    startDate: new Date(`${year}-03-01T00:00:00.000Z`),
    endDate: new Date(`${year}-07-31T00:00:00.000Z`),
  });
  const studyPlan = await createStudyPlanFixture(prisma, {
    programId: `scenario-program-${scenarioSemesterCounter}`,
    curriculumNumber: scenarioSemesterCounter,
  });
  const course = await createCourseFixture(prisma, {
    studyPlanId: studyPlan.studyPlanId,
    code: `SC-${scenarioSemesterCounter}`,
  });
  const offering = await createCourseOfferingFixture(prisma, {
    courseId: course.courseId,
    teacherId: options.teacherId,
    semesterId: semester.semesterId,
  });
  const instrument = await createInstrumentFixture(prisma, {
    courseOfferingId: offering.courseOfferingId,
    status: 'APPROVED',
    createdBy: options.teacherId,
  });
  const measurement = await createCourseMeasurementFixture(prisma, {
    courseOfferingId: offering.courseOfferingId,
    instrumentId: instrument.id,
    status: options.status ?? 'IN_PROGRESS',
    observations: options.observations ?? null,
    submittedAt: options.submittedAt ?? null,
    actorId: options.teacherId,
  });

  const studentIds: string[] = [];
  for (const status of options.recordStatuses ?? ['EVALUATED', 'NOT_EVALUATED']) {
    const student = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      status: 'ACTIVE',
    });
    await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: student.studentId,
      status,
      notEvaluatedReason: status === 'NOT_EVALUATED' ? 'DID_NOT_SUBMIT' : null,
      actorId: options.teacherId,
    });
    studentIds.push(student.studentId);
  }

  return {
    courseOfferingId: offering.courseOfferingId,
    instrumentId: instrument.id,
    semesterCode: semester.code,
    measurement,
    studentIds,
  };
}

export interface ReviewedMeasurementOptions {
  readonly teacherId: string;
  /** Estudiantes evaluados que logran el indicador (por defecto 15). */
  readonly achieved?: number;
  /** Estudiantes evaluados en total (por defecto 20). */
  readonly evaluated?: number;
  /** Estudiantes «No evaluado» adicionales (por defecto 0). */
  readonly notEvaluated?: number;
  readonly threshold?: number;
  readonly goal?: number;
}

export interface ReviewedMeasurementFixture {
  readonly courseOfferingId: string;
  readonly instrumentId: string;
  readonly measurementId: string;
  readonly indicatorId: string;
  readonly indicatorCode: string;
  readonly studentIds: readonly string[];
}

/**
 * Crea una medición Revisada con su snapshot de parámetros, un indicador `ID01` (1 criterio con
 * niveles de 5 y 20 puntos) y los registros de los estudiantes: los primeros `achieved` obtienen
 * 20 puntos (logrado con el umbral 14) y el resto 5 (HU-060).
 */
export async function createReviewedMeasurementFixture(
  prisma: PrismaClient,
  options: ReviewedMeasurementOptions,
): Promise<ReviewedMeasurementFixture> {
  const evaluated = options.evaluated ?? 20;
  const achieved = options.achieved ?? 15;
  const notEvaluated = options.notEvaluated ?? 0;

  const scenario = await createMeasurementScenarioFixture(prisma, {
    teacherId: options.teacherId,
    status: 'REVIEWED',
    recordStatuses: [],
  });
  await prisma.courseMeasurement.update({
    where: { id: scenario.measurement.id },
    data: {
      submittedAt: new Date('2026-05-10T10:00:00.000Z'),
      reviewedAt: new Date('2026-05-11T10:00:00.000Z'),
      parametersUsed: {
        META_AG: options.goal ?? 70,
        UMBRAL_LOGRADO: options.threshold ?? 14,
      },
    },
  });

  const criterion = await createInstrumentCriterionFixture(prisma, {
    instrumentId: scenario.instrumentId,
    order: 1,
  });
  const low = await createCriterionLevelFixture(prisma, {
    criterionId: criterion.id,
    order: 1,
    score: 5,
  });
  const high = await createCriterionLevelFixture(prisma, {
    criterionId: criterion.id,
    order: 2,
    score: 20,
  });
  const indicator = await createIndicatorFixture(prisma, {
    instrumentId: scenario.instrumentId,
    code: 'ID01',
  });
  await prisma.indicatorCriterion.create({
    data: { indicatorId: indicator.id, criterionId: criterion.id },
  });

  const studentIds: string[] = [];
  for (let index = 0; index < evaluated + notEvaluated; index += 1) {
    const isEvaluated = index < evaluated;
    const student = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: scenario.courseOfferingId,
      studentId: student.studentId,
      status: 'ACTIVE',
    });
    const record = await createStudentRecordFixture(prisma, {
      measurementId: scenario.measurement.id,
      studentId: student.studentId,
      status: isEvaluated ? 'EVALUATED' : 'NOT_EVALUATED',
      notEvaluatedReason: isEvaluated ? null : 'DID_NOT_SUBMIT',
      actorId: options.teacherId,
    });
    if (isEvaluated) {
      const isAchieved = index < achieved;
      await createCriterionScoreFixture(prisma, {
        recordId: record.id,
        criterionId: criterion.id,
        levelId: isAchieved ? high.id : low.id,
        score: isAchieved ? 20 : 5,
      });
    }
    studentIds.push(student.studentId);
  }

  return {
    courseOfferingId: scenario.courseOfferingId,
    instrumentId: scenario.instrumentId,
    measurementId: scenario.measurement.id,
    indicatorId: indicator.id,
    indicatorCode: indicator.code,
    studentIds,
  };
}

/**
 * Igual que `createReviewedMeasurementFixture`, pero la medición queda Enviada y sin snapshot de
 * parámetros, lista para revisarse; el instrumento tiene su indicador `ID01` (HU-063, COR-4).
 */
export async function createSentMeasurementWithIndicatorFixture(
  prisma: PrismaClient,
  options: ReviewedMeasurementOptions,
): Promise<ReviewedMeasurementFixture> {
  const fixture = await createReviewedMeasurementFixture(prisma, options);
  await prisma.courseMeasurement.update({
    where: { id: fixture.measurementId },
    data: { status: 'SENT', reviewedAt: null, parametersUsed: Prisma.DbNull },
  });
  return fixture;
}
