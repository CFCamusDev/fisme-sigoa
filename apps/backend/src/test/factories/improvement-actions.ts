import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../shared/prisma/generated/client.js';
import {
  ImprovementAction,
  type RegisterImprovementActionInput,
} from '../../modules/improvement/domain/entities/improvement-action.js';
import { ImprovementActionCode } from '../../modules/improvement/domain/value-objects/improvement-action-code.js';
import { createCatalogFixture } from './catalog.js';
import { createMinutesRow } from './minutes.js';
import { createRegisteredResolution } from './resolutions.js';
import { createSemesterFixture } from './semesters.js';
import { createSessionFixture } from './sessions.js';

let scenarioSequence = 0;

export interface ImprovementScenario {
  readonly programId: string;
  readonly programCode: string;
  readonly attributeIds: readonly string[];
  readonly objectiveIds: readonly string[];
  readonly attributeResultId: string;
  /** Miembro de un comité del programa cuyo periodo cubre cualquier fecha de prueba. */
  readonly memberId: string;
}

/**
 * Programa con catálogo (3 AG y 2 OE), un resultado de AG que no cumple la meta y un comité vigente
 * con un miembro: lo mínimo para registrar acciones de mejora. Cada llamada usa datos propios
 * (las pruebas corren en paralelo, HU-078).
 */
export interface ImprovementScenarioOptions {
  /** Usuario vinculado al miembro responsable (alcance Propio, HU-066). */
  readonly memberUserId?: string;
}

export async function createImprovementScenario(
  prisma: PrismaClient,
  options: ImprovementScenarioOptions = {},
): Promise<ImprovementScenario> {
  scenarioSequence += 1;
  const catalog = await createCatalogFixture(prisma, {
    programId: `improvement-program-${randomUUID().slice(0, 8)}`,
    attributeCount: 3,
    objectiveCount: 2,
  });
  const program = await prisma.program.findUniqueOrThrow({ where: { id: catalog.programId } });
  const attributes = await prisma.graduateAttribute.findMany({
    where: { versionId: catalog.currentVersionId as string },
    orderBy: { order: 'asc' },
    select: { id: true },
  });
  const objectives = await prisma.educationalObjective.findMany({
    where: { versionId: catalog.currentVersionId as string },
    orderBy: { order: 'asc' },
    select: { id: true },
  });
  // Los semestres no pueden solaparse: cada escenario usa un año propio.
  const uniqueYear = 2100 + Math.floor(Math.random() * 7000) + scenarioSequence;
  const semester = await createSemesterFixture(prisma, {
    code: `${uniqueYear}-I`,
    startDate: new Date(Date.UTC(uniqueYear, 0, 1)),
    endDate: new Date(Date.UTC(uniqueYear, 5, 30)),
  });
  const attributeResult = await prisma.attributeResult.create({
    data: {
      semesterId: semester.semesterId,
      attributeId: (attributes[0] as { id: string }).id,
      version: 1,
      combinedAchievement: 50,
      target: 70,
      meetsTarget: false,
      incomplete: false,
      parametersSnapshot: {},
      calculatedBy: 'seed',
      calculatedAt: new Date('2026-12-01T00:00:00.000Z'),
    },
  });
  const memberId = randomUUID();
  await prisma.qualityCommittee.create({
    data: {
      programId: program.id,
      periodStart: new Date('2020-01-01T00:00:00.000Z'),
      periodEnd: new Date('2099-12-31T00:00:00.000Z'),
      createdBy: 'seed',
      members: {
        create: [
          {
            id: memberId,
            fullName: 'Miembro de Prueba',
            degree: 'Mg.',
            position: 'PRESIDENT',
            ...(options.memberUserId ? { userId: options.memberUserId } : {}),
            createdBy: 'seed',
          },
        ],
      },
    },
  });

  return {
    programId: program.id,
    programCode: program.code,
    attributeIds: attributes.map((item) => item.id),
    objectiveIds: objectives.map((item) => item.id),
    attributeResultId: attributeResult.id,
    memberId,
  };
}

/** Acta del programa del escenario, para acciones cuyo origen es un acta. */
export async function createScenarioMinutes(
  prisma: PrismaClient,
  scenario: ImprovementScenario,
): Promise<string> {
  const { sessionId } = await createSessionFixture(prisma);
  const minutes = await createMinutesRow(prisma, { sessionId, programId: scenario.programId });
  return minutes.id;
}

/** Entidad lista para guardar, con el correlativo indicado (la asigna el repositorio en producción). */
export function buildImprovementAction(
  scenario: ImprovementScenario,
  sequence: number,
  overrides: Partial<RegisterImprovementActionInput> = {},
): ImprovementAction {
  const now = new Date('2027-03-10T15:00:00.000Z');
  return ImprovementAction.register({
    id: randomUUID(),
    programId: scenario.programId,
    code: ImprovementActionCode.of({ programCode: scenario.programCode, year: 2027, sequence }),
    source: { type: 'ATTRIBUTE_RESULT', attributeResultId: scenario.attributeResultId },
    name: 'Reforzar bases de datos',
    description: 'Actualizar el sílabo y las prácticas',
    attributeIds: scenario.attributeIds.slice(0, 2),
    objectiveIds: scenario.objectiveIds.slice(0, 1),
    deadline: new Date('2027-06-30T00:00:00.000Z'),
    resources: 'Laboratorio y horas docentes',
    goals: 'Subir el logro al 70 %',
    responsibleMemberId: scenario.memberId,
    createdBy: 'seed',
    now,
    ...overrides,
  });
}

/** Persiste una acción de mejora en BD para pruebas que requieren acciones ya creadas. */
export interface ImprovementActionStateOverrides {
  readonly status?: 'IDENTIFIED' | 'APPROVED' | 'IN_PROGRESS' | 'IMPLEMENTED' | 'EVALUATED';
  readonly planId?: string | null;
  readonly startedAt?: Date | null;
}

export async function createImprovementActionFixture(
  prisma: PrismaClient,
  scenario: ImprovementScenario,
  sequence: number,
  overrides: Partial<RegisterImprovementActionInput> = {},
  state: ImprovementActionStateOverrides = {},
): Promise<string> {
  const action = buildImprovementAction(scenario, sequence, overrides);
  const props = action.toProps();
  await prisma.improvementAction.create({
    data: {
      id: props.id,
      programId: props.programId,
      year: props.year,
      sequence: props.sequence,
      code: props.code,
      sourceType: props.source.type,
      attributeResultId:
        props.source.type === 'ATTRIBUTE_RESULT' ? props.source.attributeResultId : null,
      minutesId: props.source.type === 'MINUTES' ? props.source.minutesId : null,
      name: props.name,
      description: props.description,
      deadline: props.deadline,
      resources: props.resources,
      goals: props.goals,
      responsibleMemberId: props.responsibleMemberId,
      status: state.status ?? props.status,
      planId: state.planId === undefined ? props.planId : state.planId,
      startedAt:
        state.startedAt === undefined
          ? state.status === 'IN_PROGRESS' ||
            state.status === 'IMPLEMENTED' ||
            state.status === 'EVALUATED'
            ? new Date('2027-04-05T14:00:00.000Z')
            : props.startedAt
          : state.startedAt,
      createdBy: props.createdBy,
      createdAt: props.createdAt,
      attributes: { create: props.attributeIds.map((attributeId) => ({ attributeId })) },
      objectives: { create: props.objectiveIds.map((objectiveId) => ({ objectiveId })) },
    },
  });
  return props.id;
}

/**
 * Plan de mejora del escenario con su resolución registrada, en el estado indicado: lo que necesita
 * una acción Aprobada o En ejecución para pertenecer a un plan (HU-066).
 */
export async function createImprovementPlanFixture(
  prisma: PrismaClient,
  scenario: ImprovementScenario,
  status: 'APPROVED' | 'IN_FOLLOW_UP' | 'CLOSED' = 'APPROVED',
): Promise<string> {
  const resolutionId = await createRegisteredResolution(prisma, null, {
    type: 'IMPROVEMENT_PLAN',
    number: `RD-PM-${randomUUID().slice(0, 6)}/2027`,
  });
  const plan = await prisma.improvementPlan.create({
    data: {
      id: randomUUID(),
      programId: scenario.programId,
      year: 2027,
      status,
      resolutionId,
      submittedAt: new Date('2027-03-20T10:00:00.000Z'),
      approvedAt: new Date('2027-03-25T10:00:00.000Z'),
      createdBy: 'seed',
    },
  });
  return plan.id;
}
