import type {
  MeasurementType,
  PlanAssessmentStatus,
  PrismaClient,
  ProcessExecutionStatus,
  ProcessType,
} from '../../shared/prisma/generated/client.js';
import { createCatalogFixture } from './catalog.js';
import { createSemesterFixture } from './semesters.js';

let executionCounter = 0;

export interface PlanAssessmentExecutionFixtureOptions {
  readonly programId?: string;
  readonly catalogVersionId?: string;
  readonly semesterId?: string;
  readonly type?: ProcessType;
  readonly status?: ProcessExecutionStatus;
  readonly name?: string;
  readonly year?: number;
  readonly actorId?: string;
}

export interface PlanAssessmentExecutionFixture {
  readonly programId: string;
  readonly catalogVersionId: string;
  readonly attributeIds: readonly string[];
  readonly semesterId: string;
  readonly semesterCode: string;
  readonly executionId: string;
}

/**
 * Crea una ejecución de proceso (por defecto P622 con semestre y catálogo vigente)
 * para pruebas de integración del Plan Assessment.
 */
export async function createPlanAssessmentExecutionFixture(
  prisma: PrismaClient,
  options: PlanAssessmentExecutionFixtureOptions = {},
): Promise<PlanAssessmentExecutionFixture> {
  executionCounter += 1;
  const suffix = executionCounter;

  let programId = options.programId ?? `pa-program-${suffix}`;
  let catalogVersionId = options.catalogVersionId;

  if (!catalogVersionId) {
    const catalog = await createCatalogFixture(prisma, { programId });
    programId = catalog.programId;
    if (!catalog.currentVersionId) {
      throw new Error('La fábrica de catálogo no creó una versión vigente.');
    }
    catalogVersionId = catalog.currentVersionId;
  }

  const attrs = await prisma.graduateAttribute.findMany({
    where: { versionId: catalogVersionId },
    orderBy: { order: 'asc' },
    select: { id: true },
  });
  const attributeIds = attrs.map((attr) => attr.id);

  let semesterId = options.semesterId;
  let semesterCode: string;
  if (!semesterId) {
    const baseYear = 2000 + suffix;
    const semester = await createSemesterFixture(prisma, {
      code: `2026-PA-${suffix}`,
      startDate: new Date(Date.UTC(baseYear, 7, 1)),
      endDate: new Date(Date.UTC(baseYear, 11, 15)),
    });
    semesterId = semester.semesterId;
    semesterCode = semester.code;
  } else {
    const existingSemester = await prisma.semester.findUnique({
      where: { id: semesterId },
      select: { code: true },
    });
    semesterCode = existingSemester?.code ?? '';
  }

  const execution = await prisma.processExecution.create({
    data: {
      programId,
      type: options.type ?? 'P622',
      name: options.name ?? `Medición directa ${suffix}`,
      year: options.year ?? 2026,
      semesterId,
      catalogVersionId,
      status: options.status ?? 'IN_PROGRESS',
      createdBy: options.actorId ?? 'SEED',
    },
  });

  return {
    programId,
    catalogVersionId,
    attributeIds,
    semesterId,
    semesterCode,
    executionId: execution.id,
  };
}

export interface PlanAssessmentFixtureOptions {
  readonly executionId?: string;
  readonly semesterId?: string;
  readonly catalogVersionId?: string;
  readonly status?: PlanAssessmentStatus;
  readonly approvedBy?: string | null;
  readonly approvedAt?: Date | null;
  readonly actorId?: string;
}

export interface PlanAssessmentFixture {
  readonly planId: string;
  readonly executionId: string;
  readonly semesterId: string;
  readonly catalogVersionId: string;
  readonly attributeIds: readonly string[];
  readonly programId: string;
}

/**
 * Crea un Plan Assessment en la base de datos de pruebas.
 */
export async function createPlanAssessmentFixture(
  prisma: PrismaClient,
  options: PlanAssessmentFixtureOptions = {},
): Promise<PlanAssessmentFixture> {
  let executionId = options.executionId;
  let semesterId = options.semesterId;
  let catalogVersionId = options.catalogVersionId;
  let attributeIds: readonly string[] = [];
  let programId = '';

  if (!executionId) {
    const execFixture = await createPlanAssessmentExecutionFixture(prisma);
    executionId = execFixture.executionId;
    semesterId = execFixture.semesterId;
    catalogVersionId = execFixture.catalogVersionId;
    attributeIds = execFixture.attributeIds;
    programId = execFixture.programId;
  } else if (!semesterId || !catalogVersionId) {
    const exec = await prisma.processExecution.findUniqueOrThrow({
      where: { id: executionId },
      select: { programId: true, semesterId: true, catalogVersionId: true },
    });
    programId = exec.programId;
    semesterId = semesterId ?? exec.semesterId ?? '';
    catalogVersionId = catalogVersionId ?? exec.catalogVersionId;
  }

  const status = options.status ?? 'DRAFT';
  const approvedBy =
    options.approvedBy !== undefined
      ? options.approvedBy
      : status === 'DRAFT'
        ? null
        : 'actor-approver';
  const approvedAt =
    options.approvedAt !== undefined
      ? options.approvedAt
      : status === 'DRAFT'
        ? null
        : new Date('2026-09-01T12:00:00Z');

  const plan = await prisma.planAssessment.create({
    data: {
      executionId,
      semesterId,
      catalogVersionId,
      status,
      approvedBy,
      approvedAt,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    planId: plan.id,
    executionId,
    semesterId,
    catalogVersionId,
    attributeIds,
    programId,
  };
}

export interface PlanAssessmentItemFixtureOptions {
  readonly planId: string;
  readonly attributeId: string;
  readonly measurementType?: MeasurementType;
  readonly focus?: string;
  readonly weight?: number;
  readonly method?: string;
  readonly courseIds?: readonly string[];
  readonly evidence?: string;
  readonly responsible?: string;
  readonly frequency?: string;
  readonly target?: number;
  readonly actorId?: string;
}

/**
 * Crea una fila del Plan Assessment junto con sus cursos asociados.
 */
export async function createPlanAssessmentItemFixture(
  prisma: PrismaClient,
  options: PlanAssessmentItemFixtureOptions,
): Promise<{ readonly id: string }> {
  const measurementType = options.measurementType ?? 'DIRECT';
  const item = await prisma.planAssessmentItem.create({
    data: {
      planId: options.planId,
      attributeId: options.attributeId,
      measurementType,
      focus: options.focus ?? 'Evaluación de desempeño',
      weight: options.weight ?? (measurementType === 'DIRECT' ? 70 : 30),
      method: options.method ?? 'Rúbrica',
      evidence: options.evidence ?? 'Informe final',
      responsible: options.responsible ?? 'Coordinador de área',
      frequency: options.frequency ?? 'Semestral',
      target: options.target ?? 70,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
      ...(options.courseIds && options.courseIds.length > 0
        ? {
            courses: {
              create: options.courseIds.map((courseId) => ({ courseId })),
            },
          }
        : {}),
    },
    select: { id: true },
  });

  return item;
}
