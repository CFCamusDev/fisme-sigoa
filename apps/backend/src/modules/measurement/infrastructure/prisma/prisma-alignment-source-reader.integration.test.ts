import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { PrismaAlignmentSourceReader } from './prisma-alignment-source-reader.js';

describe('PrismaAlignmentSourceReader', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaAlignmentSourceReader(new PrismaUnitOfWork(prisma));

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('lists the courses ordered by cycle and code and the attributes ordered by order', async () => {
    const catalog = await createCatalogFixture(prisma, {
      programId: 'prog-reader-1',
      attributeCount: 3,
    });
    const plan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
    });

    await createCourseFixture(prisma, {
      studyPlanId: plan.studyPlanId,
      cycle: 2,
      code: 'SI-202',
      name: 'Base de Datos',
    });
    await createCourseFixture(prisma, {
      studyPlanId: plan.studyPlanId,
      cycle: 1,
      code: 'SI-102',
      name: 'Programación II',
    });
    await createCourseFixture(prisma, {
      studyPlanId: plan.studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Programación I',
    });

    const foundPlan = await reader.findStudyPlan(plan.studyPlanId);
    const courses = await reader.listCourses(plan.studyPlanId);
    const attributes = await reader.listAttributes(catalog.currentVersionId!);

    expect(foundPlan?.status).toBe('CURRENT');
    expect(courses.map((c) => `${c.cycle}:${c.code}`)).toEqual([
      '1:SI-101',
      '1:SI-102',
      '2:SI-202',
    ]);
    expect(attributes.map((a) => a.order)).toEqual([1, 2, 3]);
  }, 5_000);

  it('returns only the approved catalog version', async () => {
    const catalog = await createCatalogFixture(prisma, {
      programId: 'prog-reader-2',
      withCurrentVersion: false,
    });

    await prisma.catalogVersion.create({
      data: {
        programId: catalog.programId,
        number: 1,
        status: 'DRAFT',
        createdBy: 'SEED',
        updatedBy: 'SEED',
      },
    });

    expect(await reader.findCurrentCatalogVersion(catalog.programId)).toBeNull();

    const approved = await prisma.catalogVersion.create({
      data: {
        programId: catalog.programId,
        number: 2,
        status: 'APPROVED',
        createdBy: 'SEED',
        updatedBy: 'SEED',
      },
    });

    await prisma.catalogVersion.create({
      data: {
        programId: catalog.programId,
        number: 3,
        status: 'DRAFT',
        createdBy: 'SEED',
        updatedBy: 'SEED',
      },
    });

    const current = await reader.findCurrentCatalogVersion(catalog.programId);
    expect(current).toEqual({ id: approved.id, number: 2 });
  }, 5_000);
});
