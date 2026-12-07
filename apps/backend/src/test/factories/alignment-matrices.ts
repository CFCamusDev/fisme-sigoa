import type { PrismaClient } from '../../shared/prisma/generated/client.js';
import { createCatalogFixture } from './catalog.js';
import { createStudyPlanFixture } from './study-plans.js';

export interface AlignmentMatrixFixtureOptions {
  readonly id?: string;
  readonly programId?: string;
  readonly studyPlanId?: string;
  readonly catalogVersionId?: string;
  readonly markScale?: readonly string[];
  readonly actorId?: string;
}

export interface AlignmentMatrixFixture {
  readonly programId: string;
  readonly studyPlanId: string;
  readonly catalogVersionId: string;
  readonly matrixId: string;
}

/**
 * Crea una matriz de alineamiento mínima para pruebas de integración.
 */
export async function createAlignmentMatrixFixture(
  prisma: PrismaClient,
  options: AlignmentMatrixFixtureOptions = {},
): Promise<AlignmentMatrixFixture> {
  let programId = options.programId ?? 'alignment-program';
  let catalogVersionId = options.catalogVersionId;

  if (!catalogVersionId) {
    const catalog = await createCatalogFixture(prisma, { programId });
    programId = catalog.programId;
    if (!catalog.currentVersionId) {
      throw new Error('La fábrica de catálogo no creó una versión vigente.');
    }
    catalogVersionId = catalog.currentVersionId;
  }

  let studyPlanId = options.studyPlanId;
  if (!studyPlanId) {
    const plan = await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
    });
    studyPlanId = plan.studyPlanId;
  }

  const matrix = await prisma.alignmentMatrix.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      studyPlanId,
      catalogVersionId,
      markScale: options.markScale ? [...options.markScale] : ['X'],
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    programId,
    studyPlanId,
    catalogVersionId,
    matrixId: matrix.id,
  };
}

export interface AlignmentMarkFixtureOptions {
  readonly matrixId: string;
  readonly courseId: string;
  readonly attributeId: string;
  readonly mark?: string;
  readonly actorId?: string;
}

export async function createAlignmentMarkFixture(
  prisma: PrismaClient,
  options: AlignmentMarkFixtureOptions,
): Promise<{ readonly id: string }> {
  const created = await prisma.alignmentMark.create({
    data: {
      matrixId: options.matrixId,
      courseId: options.courseId,
      attributeId: options.attributeId,
      mark: options.mark ?? 'X',
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
    select: { id: true },
  });

  return created;
}
