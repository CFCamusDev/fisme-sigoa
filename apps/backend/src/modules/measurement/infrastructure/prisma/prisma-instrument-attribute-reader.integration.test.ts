import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import {
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { PrismaInstrumentAttributeReader } from './prisma-instrument-attribute-reader.js';

describe('PrismaInstrumentAttributeReader (PostgreSQL real, HU-056, INC-1, T-056-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const reader = new PrismaInstrumentAttributeReader(unitOfWork);

  it('returns DIRECT attributes of the course ordered by attribute order', async () => {
    const plan = await createPlanAssessmentFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, {
      semesterId: plan.semesterId,
    });

    const attrSecond = plan.attributeIds[2]!;
    const attrFirst = plan.attributeIds[0]!;

    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId: attrSecond,
      measurementType: 'DIRECT',
      courseIds: [offering.courseId],
    });
    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId: attrFirst,
      measurementType: 'DIRECT',
      courseIds: [offering.courseId],
    });

    const attributes = await reader.listCourseAttributes(offering.courseOfferingId);
    expect(attributes.map((attr) => attr.id)).toEqual([attrFirst, attrSecond]);
    expect(attributes.map((attr) => attr.code)).toEqual(['AG-C01', 'AG-C03']);
  }, 5_000);

  it('excludes INDIRECT items and attributes assigned only to other courses', async () => {
    const plan = await createPlanAssessmentFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, {
      semesterId: plan.semesterId,
    });
    const otherCourse = await createCourseFixture(prisma, {
      programId: 'reader-other-program',
      code: 'SIS-OTHER',
      name: 'Otro curso',
    });

    const directMine = plan.attributeIds[0]!;
    const indirectMine = plan.attributeIds[1]!;
    const directOther = plan.attributeIds[2]!;

    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId: directMine,
      measurementType: 'DIRECT',
      courseIds: [offering.courseId],
    });
    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId: indirectMine,
      measurementType: 'INDIRECT',
      courseIds: [offering.courseId],
    });
    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId: directOther,
      measurementType: 'DIRECT',
      courseIds: [otherCourse.courseId],
    });

    const attributes = await reader.listCourseAttributes(offering.courseOfferingId);
    expect(attributes.map((attr) => attr.id)).toEqual([directMine]);
  }, 5_000);

  it('returns an empty list when the course is not in the plan or offering does not exist', async () => {
    const plan = await createPlanAssessmentFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, {
      semesterId: plan.semesterId,
    });

    expect(await reader.listCourseAttributes(offering.courseOfferingId)).toEqual([]);
    expect(await reader.listCourseAttributes('non-existent-offering')).toEqual([]);
  }, 5_000);
});
