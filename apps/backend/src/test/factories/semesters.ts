import type { PrismaClient } from '../../shared/prisma/generated/client.js';

export interface SemesterFixtureOptions {
  readonly id?: string;
  readonly code?: string;
  readonly startDate?: Date;
  readonly endDate?: Date;
  readonly actorId?: string;
}

export interface SemesterFixture {
  readonly semesterId: string;
  readonly code: string;
}

let semesterCounter = 0;

/**
 * Crea un semestre mínimo para pruebas de integración.
 */
export async function createSemesterFixture(
  prisma: PrismaClient,
  options: SemesterFixtureOptions = {},
): Promise<SemesterFixture> {
  semesterCounter += 1;
  const code = options.code ?? `2026-${semesterCounter}`;
  const startDate = options.startDate ?? new Date('2026-08-01T00:00:00.000Z');
  const endDate = options.endDate ?? new Date('2026-12-15T00:00:00.000Z');

  const semester = await prisma.semester.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      code,
      startDate,
      endDate,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    semesterId: semester.id,
    code: semester.code,
  };
}
