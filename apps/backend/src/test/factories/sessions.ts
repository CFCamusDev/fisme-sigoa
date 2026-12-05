import type { PrismaClient } from '../../shared/prisma/generated/client.js';

let sessionSequence = 0;

export type SessionFixtureExecutionStatus = 'PLANNED' | 'IN_PROGRESS' | 'CLOSED';

export interface SessionFixtureOptions {
  /** Estado del proceso vinculado; por defecto `PLANNED` (la sesión admite cambios). */
  readonly executionStatus?: SessionFixtureExecutionStatus;
  /** Hora de inicio (`HH:MM`); por defecto `10:00`. Distinta por sesión si se crean varias el mismo día. */
  readonly startTime?: string;
}

export interface SessionFixture {
  readonly sessionId: string;
  readonly processExecutionId: string;
}

/**
 * Crea un programa, una versión de catálogo, un proceso, una sesión y su vínculo. Cada llamada usa
 * identificadores propios (las pruebas corren en paralelo y no comparten datos, HU-078).
 */
export async function createSessionFixture(
  prisma: PrismaClient,
  options: SessionFixtureOptions = {},
): Promise<SessionFixture> {
  sessionSequence += 1;
  const suffix = `${sessionSequence}`;
  const programId = `fx-prog-${suffix}`;
  const catalogVersionId = `fx-cv-${suffix}`;
  const processExecutionId = `fx-exec-${suffix}`;
  const sessionId = `fx-sess-${suffix}`;

  await prisma.program.create({
    data: { id: programId, code: `EPIS-${suffix}`, name: 'Programa de prueba', faculty: 'FISME' },
  });
  await prisma.catalogVersion.create({
    data: { id: catalogVersionId, programId, number: 1, status: 'APPROVED' },
  });
  await prisma.processExecution.create({
    data: {
      id: processExecutionId,
      programId,
      type: 'P613',
      name: `Revisión OE ${suffix}`,
      year: 2026,
      catalogVersionId,
      status: options.executionStatus ?? 'PLANNED',
      createdBy: 'seed',
    },
  });
  await prisma.session.create({
    data: {
      id: sessionId,
      stakeholderType: 'EMPLOYER',
      sessionDate: new Date('2026-12-10T00:00:00.000Z'),
      startTime: options.startTime ?? '10:00',
      modality: 'IN_PERSON',
      createdBy: 'seed',
    },
  });
  await prisma.sessionExecution.create({
    data: { sessionId, processExecutionId, createdBy: 'seed' },
  });

  return { sessionId, processExecutionId };
}
