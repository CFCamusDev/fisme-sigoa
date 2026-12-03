import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaMinutesTemplateReader } from './prisma-minutes-template-reader.js';

describe('PrismaMinutesTemplateReader Integration (PostgreSQL real, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaMinutesTemplateReader(new PrismaUnitOfWork(prisma));

  async function createTemplate(code: string) {
    return await prisma.template.create({
      data: { code, name: `Plantilla ${code}`, type: 'MINUTES' },
    });
  }

  async function addVersion(
    templateId: string,
    number: number,
    status: 'DRAFT' | 'PUBLISHED' | 'OBSOLETE',
  ) {
    return await prisma.templateVersion.create({
      data: {
        templateId,
        number,
        status,
        content: '<p>x</p>',
        publishedAt: status === 'DRAFT' ? null : new Date('2026-01-01T00:00:00.000Z'),
      },
    });
  }

  it('finds the latest published ACTA template version', async () => {
    const template = await createTemplate('ACTA');
    await addVersion(template.id, 1, 'OBSOLETE');
    const published = await addVersion(template.id, 2, 'PUBLISHED');
    await addVersion(template.id, 3, 'DRAFT');

    const found = await reader.findPublishedByCode('ACTA');

    expect(found).toEqual({
      id: published.id,
      number: 2,
      templateCode: 'ACTA',
      templateName: 'Plantilla ACTA',
    });
  }, 5_000);

  it('returns null when there is no published version or no such template', async () => {
    const template = await createTemplate('ACTA');
    await addVersion(template.id, 1, 'DRAFT');

    expect(await reader.findPublishedByCode('ACTA')).toBeNull();
    expect(await reader.findPublishedByCode('OTRA')).toBeNull();
  }, 5_000);

  it('summarizes a version by id, even if it is obsolete', async () => {
    const template = await createTemplate('ACTA');
    const obsolete = await addVersion(template.id, 1, 'OBSOLETE');

    expect(await reader.findVersionSummary(obsolete.id)).toMatchObject({
      id: obsolete.id,
      number: 1,
    });
    expect(await reader.findVersionSummary('missing')).toBeNull();
  }, 5_000);
});
