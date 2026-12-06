import type { PrismaClient } from '../../shared/prisma/generated/client.js';
import { createStudyPlanFixture } from './study-plans.js';

export interface CourseFixtureOptions {
  readonly id?: string;
  readonly studyPlanId?: string;
  readonly programId?: string;
  readonly cycle?: number;
  readonly code?: string;
  readonly name?: string;
  readonly credits?: number;
  readonly actorId?: string;
}

export interface CourseFixture {
  readonly studyPlanId: string;
  readonly courseId: string;
  readonly code: string;
}

/**
 * Crea un curso mínimo para pruebas de integración (y su plan/programa si no se pasa `studyPlanId`).
 */
export async function createCourseFixture(
  prisma: PrismaClient,
  options: CourseFixtureOptions = {},
): Promise<CourseFixture> {
  let studyPlanId = options.studyPlanId;

  if (!studyPlanId) {
    const plan = await createStudyPlanFixture(prisma, {
      programId: options.programId,
    });
    studyPlanId = plan.studyPlanId;
  }

  const code = options.code ?? 'SI-101';

  const course = await prisma.course.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      studyPlanId,
      cycle: options.cycle ?? 1,
      code,
      name: options.name ?? 'Algoritmos y Estructura de Datos',
      credits: options.credits ?? 4,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    studyPlanId,
    courseId: course.id,
    code: course.code,
  };
}
