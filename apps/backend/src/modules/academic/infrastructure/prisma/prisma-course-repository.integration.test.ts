import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { CourseCodeAlreadyExistsError } from '../../domain/errors/course-code-already-exists-error.js';
import { PrismaCourseRepository } from './prisma-course-repository.js';

describe('PrismaCourseRepository (integration)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaCourseRepository(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates and lists the courses of a plan', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-1',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    const created = await repository.create({
      studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
      actorId: 'actor-repo-1',
      now,
    });

    expect(created).toMatchObject({
      studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
      createdBy: 'actor-repo-1',
      createdAt: now,
      updatedAt: now,
    });

    const list = await repository.listByPlan(studyPlanId);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(created.id);
  }, 5_000);

  it('pages ordered by cycle and code', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-page',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    await repository.createMany([
      { studyPlanId, cycle: 2, code: 'SI-202', name: 'Redes', credits: 4, actorId: 'a', now },
      { studyPlanId, cycle: 1, code: 'SI-102', name: 'Cálculo', credits: 4, actorId: 'a', now },
      { studyPlanId, cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4, actorId: 'a', now },
    ]);

    const page1 = await repository.listPage({ studyPlanId, page: 1, pageSize: 2 });
    const page2 = await repository.listPage({ studyPlanId, page: 2, pageSize: 2 });

    expect(page1.total).toBe(3);
    expect(page1.items.map((item) => item.code)).toEqual(['SI-101', 'SI-102']);
    expect(page2.total).toBe(3);
    expect(page2.items.map((item) => item.code)).toEqual(['SI-202']);
  }, 5_000);

  it('creates many courses in one call', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-many',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    const empty = await repository.createMany([]);
    expect(empty).toEqual([]);

    const created = await repository.createMany([
      { studyPlanId, cycle: 1, code: 'SI-101', name: 'Curso 1', credits: 3, actorId: 'a', now },
      { studyPlanId, cycle: 2, code: 'SI-201', name: 'Curso 2', credits: 4, actorId: 'a', now },
    ]);

    expect(created).toHaveLength(2);
    expect(created.map((c) => c.code)).toEqual(['SI-101', 'SI-201']);
  }, 5_000);

  it('rejects a repeated code in the same plan with the typed error', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-dup',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    await repository.create({
      studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos',
      credits: 4,
      actorId: 'actor-1',
      now,
    });

    await expect(
      repository.create({
        studyPlanId,
        cycle: 2,
        code: 'SI-101',
        name: 'Duplicado',
        credits: 3,
        actorId: 'actor-1',
        now,
      }),
    ).rejects.toThrow(CourseCodeAlreadyExistsError);
  }, 5_000);

  it('allows the same code in different plans', async () => {
    const planA = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-iso-a',
      curriculumNumber: 4,
    });
    const planB = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-iso-b',
      curriculumNumber: 5,
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    const c1 = await repository.create({
      studyPlanId: planA.studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos A',
      credits: 4,
      actorId: 'a',
      now,
    });
    const c2 = await repository.create({
      studyPlanId: planB.studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos B',
      credits: 4,
      actorId: 'a',
      now,
    });

    expect(c1.id).not.toBe(c2.id);
  }, 5_000);

  it('enforces the cycle and credits CHECK constraints', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-check',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    await expect(
      repository.create({
        studyPlanId,
        cycle: 13,
        code: 'SI-130',
        name: 'Ciclo invalido',
        credits: 4,
        actorId: 'a',
        now,
      }),
    ).rejects.toThrow();

    await expect(
      repository.create({
        studyPlanId,
        cycle: 1,
        code: 'SI-131',
        name: 'Creditos invalidos',
        credits: 31,
        actorId: 'a',
        now,
      }),
    ).rejects.toThrow();
  }, 5_000);

  it('finds a course by id and returns null when missing', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-repo-find',
    });
    const created = await repository.create({
      studyPlanId,
      cycle: 3,
      code: 'SI-305',
      name: 'Ingenieria de Software',
      credits: 4,
      actorId: 'a',
      now: new Date('2026-06-01T12:00:00.000Z'),
    });

    const found = await repository.findById(created.id);
    expect(found?.id).toBe(created.id);
    expect(found?.code).toBe('SI-305');

    expect(await repository.findById('missing-course-id')).toBeNull();
  }, 5_000);
});
