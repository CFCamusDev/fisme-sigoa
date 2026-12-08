import type {
  CriterionLevel,
  Indicator,
  IndicatorCalculationMode,
  Instrument,
  InstrumentCriterion,
  InstrumentStatus,
  InstrumentType,
  PrismaClient,
} from '../../shared/prisma/generated/client.js';
import { createCatalogFixture } from './catalog.js';
import { createCourseOfferingFixture } from './course-offerings.js';

let instrumentCounter = 0;
let criterionCounter = 0;
let levelCounter = 0;
let indicatorCounter = 0;

export interface InstrumentFixtureOptions {
  readonly id?: string;
  readonly courseOfferingId?: string;
  readonly type?: InstrumentType;
  readonly title?: string;
  readonly version?: number;
  readonly status?: InstrumentStatus;
  readonly maxScore?: number;
  readonly sourceInstrumentId?: string | null;
  readonly createdBy?: string;
  readonly updatedBy?: string | null;
}

export interface ExampleInstrumentFixtureOptions {
  readonly id?: string;
  readonly exampleCode?: string;
  readonly type?: InstrumentType;
  readonly title?: string;
  readonly version?: number;
  readonly maxScore?: number;
}

export interface InstrumentCriterionFixtureOptions {
  readonly id?: string;
  readonly instrumentId?: string;
  readonly order?: number;
  readonly description?: string;
}

export interface CriterionLevelFixtureOptions {
  readonly id?: string;
  readonly criterionId?: string;
  readonly order?: number;
  readonly label?: string;
  readonly descriptor?: string;
  readonly score?: number;
}

/**
 * Crea un instrumento asociado a un curso del semestre en BD para pruebas de integración.
 */
export async function createInstrumentFixture(
  prisma: PrismaClient,
  options: InstrumentFixtureOptions = {},
): Promise<Instrument> {
  instrumentCounter += 1;
  const suffix = instrumentCounter;

  const courseOfferingId =
    options.courseOfferingId ?? (await createCourseOfferingFixture(prisma)).courseOfferingId;

  return prisma.instrument.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      courseOfferingId,
      exampleCode: null,
      type: options.type ?? 'RUBRIC',
      title: options.title ?? `Instrumento de prueba ${suffix}`,
      version: options.version ?? 1,
      status: options.status ?? 'DRAFT',
      maxScore: options.maxScore ?? 0,
      sourceInstrumentId: options.sourceInstrumentId ?? null,
      createdBy: options.createdBy ?? 'test-actor',
      updatedBy: options.updatedBy ?? null,
    },
  });
}

/**
 * Crea un instrumento de ejemplo institucional (sin curso y aprobado) para pruebas de integración.
 */
export async function createExampleInstrumentFixture(
  prisma: PrismaClient,
  options: ExampleInstrumentFixtureOptions = {},
): Promise<Instrument> {
  instrumentCounter += 1;
  const suffix = instrumentCounter;

  return prisma.instrument.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      courseOfferingId: null,
      exampleCode: options.exampleCode ?? `INS-TEST-${suffix}-${Date.now()}`,
      type: options.type ?? 'RUBRIC',
      title: options.title ?? `Instrumento ejemplo ${suffix}`,
      version: options.version ?? 1,
      status: 'APPROVED',
      maxScore: options.maxScore ?? 20,
      sourceInstrumentId: null,
      createdBy: null,
      updatedBy: null,
    },
  });
}

/**
 * Crea un criterio de instrumento en BD para pruebas de integración.
 */
export async function createInstrumentCriterionFixture(
  prisma: PrismaClient,
  options: InstrumentCriterionFixtureOptions = {},
): Promise<InstrumentCriterion> {
  criterionCounter += 1;
  const suffix = criterionCounter;

  const instrumentId = options.instrumentId ?? (await createInstrumentFixture(prisma)).id;
  const order =
    options.order ??
    ((
      await prisma.instrumentCriterion.aggregate({
        where: { instrumentId },
        _max: { order: true },
      })
    )._max.order ?? 0) + 1;

  return prisma.instrumentCriterion.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      instrumentId,
      order,
      description: options.description ?? `Criterio de evaluación ${suffix}`,
    },
  });
}

/**
 * Crea un nivel de criterio en BD para pruebas de integración.
 */
export async function createCriterionLevelFixture(
  prisma: PrismaClient,
  options: CriterionLevelFixtureOptions = {},
): Promise<CriterionLevel> {
  levelCounter += 1;
  const suffix = levelCounter;

  const criterionId = options.criterionId ?? (await createInstrumentCriterionFixture(prisma)).id;
  const order =
    options.order ??
    ((
      await prisma.criterionLevel.aggregate({
        where: { criterionId },
        _max: { order: true },
      })
    )._max.order ?? 0) + 1;

  return prisma.criterionLevel.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      criterionId,
      order,
      label: options.label ?? `Nivel ${suffix}`,
      descriptor: options.descriptor ?? `Descriptor del nivel ${suffix}`,
      score: options.score ?? 4,
    },
  });
}

export interface IndicatorFixtureOptions {
  readonly id?: string;
  readonly instrumentId?: string;
  readonly attributeId?: string;
  readonly code?: string;
  readonly calculationMode?: IndicatorCalculationMode;
}

/**
 * Crea un indicador en BD; si no se indica atributo, crea un catálogo mínimo propio (HU-060).
 */
export async function createIndicatorFixture(
  prisma: PrismaClient,
  options: IndicatorFixtureOptions = {},
): Promise<Indicator> {
  indicatorCounter += 1;
  const suffix = indicatorCounter;

  const instrumentId = options.instrumentId ?? (await createInstrumentFixture(prisma)).id;
  let attributeId = options.attributeId;
  if (!attributeId) {
    const catalog = await createCatalogFixture(prisma, {
      programId: `indicator-fixture-program-${suffix}`,
      objectiveCount: 1,
      attributeCount: 1,
    });
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
      select: { id: true },
    });
    attributeId = attribute.id;
  }

  return prisma.indicator.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      instrumentId,
      attributeId,
      code: options.code ?? `ID${String(suffix).padStart(2, '0')}`,
      calculationMode: options.calculationMode ?? 'SUM',
    },
  });
}
