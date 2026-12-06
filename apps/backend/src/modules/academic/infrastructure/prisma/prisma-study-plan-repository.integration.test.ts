import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '../../../../shared/errors/app-error.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { StudyPlanAlreadyExistsError } from '../../domain/errors/study-plan-already-exists-error.js';
import { PrismaStudyPlanRepository } from './prisma-study-plan-repository.js';

describe('PrismaStudyPlanRepository (integration)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaStudyPlanRepository(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('persists a plan with status and audit fields', async () => {
    const program = await prisma.program.create({
      data: {
        id: 'prog-repo-1',
        code: 'EPIS-REPO-1',
        name: 'Programa de prueba',
        faculty: 'FISME',
      },
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    const created = await repository.create({
      programId: program.id,
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      actorId: 'actor-repo-1',
      now,
    });

    expect(created).toMatchObject({
      programId: program.id,
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdBy: 'actor-repo-1',
      createdAt: now,
      updatedAt: now,
    });

    const row = await prisma.studyPlan.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.updatedBy).toBeNull();
  }, 5_000);

  it('lists a program plans with the current one first', async () => {
    const { programId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-list',
      curriculumNumber: 3,
      version: 1,
      status: 'HISTORICAL',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 5,
      version: 2,
      status: 'HISTORICAL',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 5,
      version: 1,
      status: 'HISTORICAL',
    });

    const page = await repository.listPage({ programId, page: 1, pageSize: 10 });

    expect(page.total).toBe(4);
    expect(
      page.items.map((item) => ({
        curriculumNumber: item.curriculumNumber,
        version: item.version,
        status: item.status,
      })),
    ).toEqual([
      { curriculumNumber: 4, version: 1, status: 'CURRENT' },
      { curriculumNumber: 5, version: 2, status: 'HISTORICAL' },
      { curriculumNumber: 5, version: 1, status: 'HISTORICAL' },
      { curriculumNumber: 3, version: 1, status: 'HISTORICAL' },
    ]);
  }, 5_000);

  it('paginates the list', async () => {
    const { programId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-page',
      curriculumNumber: 1,
      version: 1,
      status: 'CURRENT',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 2,
      version: 1,
      status: 'HISTORICAL',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 3,
      version: 1,
      status: 'HISTORICAL',
    });

    const page1 = await repository.listPage({ programId, page: 1, pageSize: 2 });
    const page2 = await repository.listPage({ programId, page: 2, pageSize: 2 });

    expect(page1.total).toBe(3);
    expect(page1.items.map((item) => item.curriculumNumber)).toEqual([1, 3]);
    expect(page2.total).toBe(3);
    expect(page2.items.map((item) => item.curriculumNumber)).toEqual([2]);
  }, 5_000);

  it('isolates plans of different programs', async () => {
    await createStudyPlanFixture(prisma, {
      programId: 'prog-a',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    await createStudyPlanFixture(prisma, {
      programId: 'prog-b',
      curriculumNumber: 9,
      version: 1,
      status: 'CURRENT',
    });

    const plansA = await repository.listByProgram('prog-a');
    const plansB = await repository.listByProgram('prog-b');

    expect(plansA).toHaveLength(1);
    expect(plansA[0]?.curriculumNumber).toBe(4);
    expect(plansB).toHaveLength(1);
    expect(plansB[0]?.curriculumNumber).toBe(9);
  }, 5_000);

  it('finds the current plan', async () => {
    const { programId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-current',
      curriculumNumber: 3,
      version: 1,
      status: 'HISTORICAL',
    });
    const current = await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    const found = await repository.findCurrent(programId);

    expect(found?.id).toBe(current.studyPlanId);
    expect(found?.status).toBe('CURRENT');
  }, 5_000);

  it('updates the status', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-status',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    const now = new Date('2026-06-02T15:30:00.000Z');

    const updated = await repository.setStatus({
      id: studyPlanId,
      status: 'HISTORICAL',
      actorId: 'actor-updater',
      now,
    });

    expect(updated.status).toBe('HISTORICAL');
    expect(updated.updatedAt).toEqual(now);

    const row = await prisma.studyPlan.findUniqueOrThrow({ where: { id: studyPlanId } });
    expect(row.updatedBy).toBe('actor-updater');
  }, 5_000);

  it('maps a duplicated number and version to StudyPlanAlreadyExistsError', async () => {
    const { programId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-dup',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    await expect(
      repository.create({
        programId,
        curriculumNumber: 4,
        version: 1,
        status: 'HISTORICAL',
        actorId: 'actor-1',
        now: new Date('2026-06-03T10:00:00.000Z'),
      }),
    ).rejects.toThrow(StudyPlanAlreadyExistsError);
  }, 5_000);

  it('rejects a second current plan through the partial index', async () => {
    const { programId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-partial',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    await expect(
      repository.create({
        programId,
        curriculumNumber: 5,
        version: 1,
        status: 'CURRENT',
        actorId: 'actor-1',
        now: new Date('2026-06-03T10:00:00.000Z'),
      }),
    ).rejects.toThrow(ConflictError);
  }, 5_000);

  it('returns null for an unknown id under lock', async () => {
    const found = await uow.run(async () => repository.findByIdForUpdate('non-existent-id'));

    expect(found).toBeNull();
  }, 5_000);

  it('finds a plan by id without locking', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-repo-find-by-id',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    const found = await repository.findById(studyPlanId);

    expect(found?.id).toBe(studyPlanId);
    expect(found?.curriculumNumber).toBe(4);
  }, 5_000);

  it('returns null for an unknown id', async () => {
    const found = await repository.findById('non-existent-id');

    expect(found).toBeNull();
  }, 5_000);
});
