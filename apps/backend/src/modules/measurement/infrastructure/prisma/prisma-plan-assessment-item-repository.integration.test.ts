import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createPlanAssessmentFixture } from '../../../../test/factories/plan-assessments.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { PrismaPlanAssessmentItemRepository } from './prisma-plan-assessment-item-repository.js';

describe('PrismaPlanAssessmentItemRepository', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaPlanAssessmentItemRepository(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('upserts rows by attribute and type and replaces their courses', async () => {
    const fixture = await createPlanAssessmentFixture(prisma);
    const studyPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
    });
    const courseA = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: 'SI-101',
      cycle: 1,
    });
    const courseB = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: 'SI-102',
      cycle: 2,
    });
    const attributeId = fixture.attributeIds[0]!;

    await unitOfWork.run(() =>
      repository.applyAttributeChanges({
        planId: fixture.planId,
        attributeId,
        toUpsert: [
          {
            measurementType: 'DIRECT',
            focus: 'Evaluación inicial',
            weight: 70,
            method: 'Rúbrica',
            courseIds: [courseA.courseId],
            evidence: 'Informe 1',
            responsible: 'Coordinador',
            frequency: 'Semestral',
            target: 70,
          },
        ],
        toDeleteTypes: [],
        actorId: 'actor-1',
      }),
    );

    await unitOfWork.run(() =>
      repository.applyAttributeChanges({
        planId: fixture.planId,
        attributeId,
        toUpsert: [
          {
            measurementType: 'DIRECT',
            focus: 'Evaluación actualizada',
            weight: 60,
            method: 'Lista de cotejo',
            courseIds: [courseB.courseId],
            evidence: 'Informe 2',
            responsible: 'Director',
            frequency: 'Anual',
            target: 75,
          },
        ],
        toDeleteTypes: [],
        actorId: 'actor-2',
      }),
    );

    const items = await repository.listByPlan(fixture.planId);
    expect(items).toHaveLength(1);
    expect(items[0]?.focus).toBe('Evaluación actualizada');
    expect(items[0]?.weight).toBe(60);
    expect(items[0]?.target).toBe(75);
    expect(items[0]?.courses.map((c) => c.id)).toEqual([courseB.courseId]);
  }, 5_000);

  it('deletes the rows of removed types and their course links', async () => {
    const fixture = await createPlanAssessmentFixture(prisma);
    const studyPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: 'SI-201',
    });
    const attributeId = fixture.attributeIds[0]!;

    await unitOfWork.run(() =>
      repository.applyAttributeChanges({
        planId: fixture.planId,
        attributeId,
        toUpsert: [
          {
            measurementType: 'DIRECT',
            focus: 'Directa',
            weight: 70,
            method: 'Rúbrica',
            courseIds: [course.courseId],
            evidence: 'Proyecto',
            responsible: 'Docente',
            frequency: 'Semestral',
            target: 70,
          },
          {
            measurementType: 'INDIRECT',
            focus: 'Indirecta',
            weight: 30,
            method: 'Encuesta',
            courseIds: [],
            evidence: 'Resultados',
            responsible: 'Comité',
            frequency: 'Anual',
            target: 70,
          },
        ],
        toDeleteTypes: [],
        actorId: 'actor-1',
      }),
    );

    await unitOfWork.run(() =>
      repository.applyAttributeChanges({
        planId: fixture.planId,
        attributeId,
        toUpsert: [],
        toDeleteTypes: ['DIRECT'],
        actorId: 'actor-2',
      }),
    );

    const items = await repository.listByPlan(fixture.planId);
    expect(items.map((item) => item.measurementType)).toEqual(['INDIRECT']);

    const remainingLinks = await prisma.planAssessmentItemCourse.count({
      where: { courseId: course.courseId },
    });
    expect(remainingLinks).toBe(0);
  }, 5_000);

  it('lists items ordered by attribute order and type', async () => {
    const fixture = await createPlanAssessmentFixture(prisma);
    const studyPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: 'SI-301',
    });
    const [attr1, attr2] = fixture.attributeIds;

    await unitOfWork.run(() =>
      repository.applyAttributeChanges({
        planId: fixture.planId,
        attributeId: attr2!,
        toUpsert: [
          {
            measurementType: 'INDIRECT',
            focus: 'Indirecta 2',
            weight: 30,
            method: 'Encuesta',
            courseIds: [],
            evidence: 'Acta',
            responsible: 'Comité',
            frequency: 'Anual',
            target: 70,
          },
        ],
        toDeleteTypes: [],
        actorId: 'actor-1',
      }),
    );

    await unitOfWork.run(() =>
      repository.applyAttributeChanges({
        planId: fixture.planId,
        attributeId: attr1!,
        toUpsert: [
          {
            measurementType: 'INDIRECT',
            focus: 'Indirecta 1',
            weight: 30,
            method: 'Encuesta',
            courseIds: [],
            evidence: 'Acta',
            responsible: 'Comité',
            frequency: 'Anual',
            target: 70,
          },
          {
            measurementType: 'DIRECT',
            focus: 'Directa 1',
            weight: 70,
            method: 'Rúbrica',
            courseIds: [course.courseId],
            evidence: 'Informe',
            responsible: 'Docente',
            frequency: 'Semestral',
            target: 70,
          },
        ],
        toDeleteTypes: [],
        actorId: 'actor-1',
      }),
    );

    const items = await repository.listByPlan(fixture.planId);
    expect(items.map((item) => `${item.attributeId}:${item.measurementType}`)).toEqual([
      `${attr1}:DIRECT`,
      `${attr1}:INDIRECT`,
      `${attr2}:INDIRECT`,
    ]);
  }, 5_000);

  it('keeps one row per type under simultaneous upserts', async () => {
    const fixture = await createPlanAssessmentFixture(prisma);
    const studyPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: 'SI-401',
    });
    const attributeId = fixture.attributeIds[0]!;

    await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        unitOfWork.run(() =>
          repository.applyAttributeChanges({
            planId: fixture.planId,
            attributeId,
            toUpsert: [
              {
                measurementType: 'DIRECT',
                focus: `Enfoque ${index}`,
                weight: 70,
                method: 'Rúbrica',
                courseIds: [course.courseId],
                evidence: 'Informe',
                responsible: 'Coordinador',
                frequency: 'Semestral',
                target: 70,
              },
            ],
            toDeleteTypes: [],
            actorId: `actor-${index}`,
          }),
        ),
      ),
    );

    const items = await repository.listByPlan(fixture.planId);
    expect(items).toHaveLength(1);
    expect(items[0]?.measurementType).toBe('DIRECT');
  }, 5_000);
});
