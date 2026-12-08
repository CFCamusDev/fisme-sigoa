import type { PrismaClient } from '../../shared/prisma/generated/client.js';
import { OFFICIAL_TEMPLATES } from '../../modules/templates/infrastructure/prisma/seed/template-seed-data.js';

/**
 * Crea la plantilla oficial `code` del catálogo de semillas con su versión 1 publicada, para
 * pruebas que exportan un anexo con su HTML real (HU-060). Cada prueba crea la suya.
 */
export async function createPublishedOfficialTemplateFixture(
  prisma: PrismaClient,
  code: string,
): Promise<void> {
  const definition = OFFICIAL_TEMPLATES.find((template) => template.code === code);
  if (!definition) {
    throw new Error(`La plantilla oficial ${code} no está en el catálogo de semillas.`);
  }

  const created = await prisma.template.create({
    data: {
      code: definition.code,
      name: definition.name,
      type: definition.type,
      variables: definition.variables.map(({ key, label }) => ({ key, label })),
      createdBy: 'SEED',
    },
  });
  await prisma.templateVersion.create({
    data: {
      templateId: created.id,
      number: 1,
      status: 'PUBLISHED',
      content: definition.content,
      createdBy: 'SEED',
      publishedBy: 'SEED',
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  });
}
