import type { PrismaClient } from '../../shared/prisma/generated/client.js';

let minutesFixtureSequence = 0;

export type MinutesRowStatus = 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';

export interface MinutesRowOptions {
  readonly sessionId: string;
  readonly programId?: string;
  readonly templateVersionId?: string;
  readonly year?: number;
  readonly sequence?: number;
  readonly status?: MinutesRowStatus;
  /** Acta que esta corrige (RF-046). */
  readonly correctedMinutesId?: string;
  readonly correctionReason?: string;
}

export interface MinutesRow {
  readonly id: string;
  readonly programId: string;
  readonly templateVersionId: string;
}

/** Crea una plantilla ACTA con una versión publicada; devuelve el id de la versión. */
export async function createMinutesTemplateVersionRow(prisma: PrismaClient): Promise<string> {
  minutesFixtureSequence += 1;
  const template = await prisma.template.create({
    data: {
      code: `ACTA-FX-${minutesFixtureSequence}`,
      name: 'Acta de prueba',
      type: 'MINUTES',
    },
  });
  const version = await prisma.templateVersion.create({
    data: {
      templateId: template.id,
      number: 1,
      status: 'PUBLISHED',
      content: '<p>Acta de prueba</p>',
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  });
  return version.id;
}

/** Crea un programa de prueba con código propio y devuelve su id. */
export async function createMinutesProgramRow(prisma: PrismaClient): Promise<string> {
  minutesFixtureSequence += 1;
  const program = await prisma.program.create({
    data: {
      code: `MIN-${minutesFixtureSequence}`,
      name: 'Programa de prueba',
      faculty: 'FISME',
    },
  });
  return program.id;
}

/**
 * Inserta un acta en la sesión indicada. Crea el programa y la versión de plantilla si no se pasan.
 * Cada llamada usa identificadores propios (las pruebas corren en paralelo, HU-078).
 */
export async function createMinutesRow(
  prisma: PrismaClient,
  options: MinutesRowOptions,
): Promise<MinutesRow> {
  minutesFixtureSequence += 1;
  const programId = options.programId ?? (await createMinutesProgramRow(prisma));
  const templateVersionId =
    options.templateVersionId ?? (await createMinutesTemplateVersionRow(prisma));
  const year = options.year ?? 2026;
  const sequence = options.sequence ?? minutesFixtureSequence;
  const row = await prisma.minutes.create({
    data: {
      sessionId: options.sessionId,
      programId,
      year,
      sequence,
      number: `AM-FX-${sequence}/${year}`,
      status: options.status ?? 'DRAFT',
      templateVersionId,
      correctedMinutesId: options.correctedMinutesId ?? null,
      correctionReason: options.correctionReason ?? null,
      content: { schemaVersion: 1 },
      createdBy: 'seed',
    },
  });
  return { id: row.id, programId, templateVersionId };
}

export async function createMinutesEvidenceLinkRow(
  prisma: PrismaClient,
  options: { minutesId: string; evidenceId: string; order?: number },
): Promise<string> {
  const row = await prisma.minutesEvidence.create({
    data: {
      minutesId: options.minutesId,
      evidenceId: options.evidenceId,
      order: options.order ?? 1,
    },
  });
  return row.id;
}
