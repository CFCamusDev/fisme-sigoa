import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createAlignmentMarkFixture,
  createAlignmentMatrixFixture,
} from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createPlanAssessmentExecutionFixture } from '../../../../test/factories/plan-assessments.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { PrismaPlanAssessmentSourceReader } from './prisma-plan-assessment-source-reader.js';

describe('PrismaPlanAssessmentSourceReader', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const reader = new PrismaPlanAssessmentSourceReader(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('lists attributes of the catalog version ordered by order', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);

    const attributes = await reader.listAttributes(fixture.catalogVersionId);

    expect(attributes.length).toBeGreaterThan(0);
    const orders = attributes.map((attr) => attr.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  }, 5_000);

  it('lists only courses marked for the attribute in the current plan', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);
    const currentPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
      status: 'CURRENT',
      curriculumNumber: 2025,
      version: 1,
    });
    const historicalPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
      status: 'HISTORICAL',
      curriculumNumber: 2020,
      version: 1,
    });

    const currentCourseMarked = await createCourseFixture(prisma, {
      studyPlanId: currentPlan.studyPlanId,
      code: 'SI-101',
      cycle: 1,
    });
    const currentCourseUnmarked = await createCourseFixture(prisma, {
      studyPlanId: currentPlan.studyPlanId,
      code: 'SI-102',
      cycle: 2,
    });
    const historicalCourseMarked = await createCourseFixture(prisma, {
      studyPlanId: historicalPlan.studyPlanId,
      code: 'SI-099',
      cycle: 1,
    });

    const currentMatrix = await createAlignmentMatrixFixture(prisma, {
      programId: fixture.programId,
      studyPlanId: currentPlan.studyPlanId,
      catalogVersionId: fixture.catalogVersionId,
    });
    const historicalMatrix = await createAlignmentMatrixFixture(prisma, {
      programId: fixture.programId,
      studyPlanId: historicalPlan.studyPlanId,
      catalogVersionId: fixture.catalogVersionId,
    });

    const targetAttributeId = fixture.attributeIds[0]!;

    await createAlignmentMarkFixture(prisma, {
      matrixId: currentMatrix.matrixId,
      courseId: currentCourseMarked.courseId,
      attributeId: targetAttributeId,
    });
    await createAlignmentMarkFixture(prisma, {
      matrixId: historicalMatrix.matrixId,
      courseId: historicalCourseMarked.courseId,
      attributeId: targetAttributeId,
    });

    const aligned = await reader.listAlignedCourses(fixture.programId, fixture.catalogVersionId);

    expect(aligned.map((c) => c.courseId)).toEqual([currentCourseMarked.courseId]);
    expect(aligned.map((c) => c.courseId)).not.toContain(currentCourseUnmarked.courseId);
    expect(aligned.map((c) => c.courseId)).not.toContain(historicalCourseMarked.courseId);
  }, 5_000);

  it('reports the type and status of the execution', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma, {
      type: 'P622',
      status: 'IN_PROGRESS',
    });

    const info = await reader.findExecution(fixture.executionId);

    expect(info).not.toBeNull();
    expect(info?.type).toBe('P622');
    expect(info?.status).toBe('IN_PROGRESS');
    expect(info?.semester?.id).toBe(fixture.semesterId);
    expect(info?.catalogVersion.id).toBe(fixture.catalogVersionId);
  }, 5_000);
});
