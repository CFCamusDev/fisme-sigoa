import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createMeasurementScenarioFixture } from '../../../../test/factories/course-measurements.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import {
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { PrismaAnnex11SourceReader } from './prisma-annex-11-source-reader.js';

describe('PrismaAnnex11SourceReader (PostgreSQL real, HU-060, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaAnnex11SourceReader(new PrismaUnitOfWork(prisma));

  it('reads the course, the curriculum and the teacher name', async () => {
    const teacher = await createTeacherFixture(prisma, { roleCode: null });
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.teacherId,
    });
    const course = await prisma.courseOffering.findUniqueOrThrow({
      where: { id: scenario.courseOfferingId },
      select: { course: { select: { name: true, cycle: true, studyPlan: true } } },
    });

    const source = await reader.findCourseSource(scenario.courseOfferingId);

    expect(source).toEqual({
      courseName: course.course.name,
      cycle: course.course.cycle,
      curriculumNumber: course.course.studyPlan.curriculumNumber,
      teacherName: teacher.fullName,
    });
  }, 5_000);

  it('returns a null teacher name for a course without teacher and null for an unknown one', async () => {
    const teacher = await createTeacherFixture(prisma, { roleCode: null });
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.teacherId,
    });
    await prisma.courseOffering.update({
      where: { id: scenario.courseOfferingId },
      data: { teacherId: null },
    });

    expect((await reader.findCourseSource(scenario.courseOfferingId))?.teacherName).toBeNull();
    expect(await reader.findCourseSource('unknown-offering')).toBeNull();
  }, 5_000);

  it('reads the attribute name', async () => {
    const plan = await createPlanAssessmentFixture(prisma);
    const attributeId = plan.attributeIds[0]!;
    const attribute = await prisma.graduateAttribute.findUniqueOrThrow({
      where: { id: attributeId },
      select: { name: true },
    });

    expect(await reader.findAttributeName(attributeId)).toBe(attribute.name);
    expect(await reader.findAttributeName('unknown-attribute')).toBeNull();
  }, 5_000);

  it('reads the direct target only from an approved plan of the semester', async () => {
    const approved = await createPlanAssessmentFixture(prisma, { status: 'APPROVED' });
    const attributeId = approved.attributeIds[0]!;
    await createPlanAssessmentItemFixture(prisma, {
      planId: approved.planId,
      attributeId,
      measurementType: 'DIRECT',
      target: 80,
    });
    await createPlanAssessmentItemFixture(prisma, {
      planId: approved.planId,
      attributeId,
      measurementType: 'INDIRECT',
      target: 55,
    });

    expect(
      await reader.findApprovedDirectTarget({ semesterId: approved.semesterId, attributeId }),
    ).toBe(80);
    expect(
      await reader.findApprovedDirectTarget({ semesterId: 'other-semester', attributeId }),
    ).toBeNull();
  }, 5_000);

  it('ignores the target of a plan that is still a draft', async () => {
    const draft = await createPlanAssessmentFixture(prisma, { status: 'DRAFT' });
    const attributeId = draft.attributeIds[0]!;
    await createPlanAssessmentItemFixture(prisma, {
      planId: draft.planId,
      attributeId,
      measurementType: 'DIRECT',
      target: 90,
    });

    expect(
      await reader.findApprovedDirectTarget({ semesterId: draft.semesterId, attributeId }),
    ).toBeNull();
  }, 5_000);
});
