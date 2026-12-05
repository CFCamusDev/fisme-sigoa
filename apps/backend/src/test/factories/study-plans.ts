import type { PrismaClient, StudyPlanStatus } from '../../shared/prisma/generated/client.js';

export interface StudyPlanFixtureOptions {
  readonly id?: string;
  readonly programId?: string;
  readonly createProgram?: boolean;
  readonly curriculumNumber?: number;
  readonly version?: number;
  readonly status?: StudyPlanStatus;
  readonly actorId?: string;
}

export interface StudyPlanFixture {
  readonly programId: string;
  readonly studyPlanId: string;
}

/**
 * Crea un plan de estudios mínimo para pruebas de integración (y su programa si `createProgram` no es `false`).
 */
export async function createStudyPlanFixture(
  prisma: PrismaClient,
  options: StudyPlanFixtureOptions = {},
): Promise<StudyPlanFixture> {
  const programId = options.programId ?? 'academic-program';

  if (options.createProgram !== false) {
    await prisma.program.upsert({
      where: { id: programId },
      update: {},
      create: {
        id: programId,
        code: `EPIS-${programId}`,
        name: 'Programa de prueba',
        faculty: 'FISME',
      },
    });
  }

  const plan = await prisma.studyPlan.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      programId,
      curriculumNumber: options.curriculumNumber ?? 4,
      version: options.version ?? 1,
      status: options.status ?? 'CURRENT',
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    programId,
    studyPlanId: plan.id,
  };
}
