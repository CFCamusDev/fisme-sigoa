import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import {
  createExampleInstrumentFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { InstrumentAlreadyExistsError } from '../../domain/errors/instrument-errors.js';
import { PrismaInstrumentRepository } from './prisma-instrument-repository.js';

describe('PrismaInstrumentRepository (PostgreSQL real, HU-055, T-055-25)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaInstrumentRepository(unitOfWork);

  it('creates a draft and returns it mapped', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    const created = await repository.create({
      courseOfferingId: offering.courseOfferingId,
      type: 'RUBRIC',
      title: 'Rúbrica de proyecto final',
      version: 1,
      createdBy: 'teacher-1',
    });

    expect(created).toMatchObject({
      courseOfferingId: offering.courseOfferingId,
      exampleCode: null,
      isExample: false,
      type: 'RUBRIC',
      title: 'Rúbrica de proyecto final',
      version: 1,
      status: 'DRAFT',
      maxScore: 0,
      sourceInstrumentId: null,
      createdBy: 'teacher-1',
      updatedBy: null,
    });
    expect(created.id).toBeTruthy();

    const found = await repository.findById(created.id);
    expect(found).toEqual(created);
  });

  it('raises a typed conflict on a repeated course, title and version', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    await repository.create({
      courseOfferingId: offering.courseOfferingId,
      type: 'CHECKLIST',
      title: 'Lista de cotejo única',
      version: 1,
      createdBy: 'teacher-1',
    });

    await expect(
      repository.create({
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        title: 'Lista de cotejo única',
        version: 1,
        createdBy: 'teacher-1',
      }),
    ).rejects.toThrow(InstrumentAlreadyExistsError);
  });

  it('keeps one row and raises a typed conflict under simultaneous inserts of the same title and version', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    for (let round = 1; round <= 5; round++) {
      const title = `Rúbrica concurrente ${round}`;
      const outcomes = await Promise.allSettled(
        Array.from({ length: 8 }, () =>
          repository.create({
            courseOfferingId: offering.courseOfferingId,
            type: 'RUBRIC',
            title,
            version: 1,
            createdBy: 'teacher-1',
          }),
        ),
      );

      const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      const rejected = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(7);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(InstrumentAlreadyExistsError);
      }
    }

    const total = await prisma.instrument.count({
      where: { courseOfferingId: offering.courseOfferingId },
    });
    expect(total).toBe(5);
  });

  it('finds the highest version by course and title', async () => {
    const offering = await createCourseOfferingFixture(prisma, { group: 'A' });
    const otherOffering = await createCourseOfferingFixture(prisma, {
      courseId: offering.courseId,
      semesterId: offering.semesterId,
      group: 'B',
    });

    expect(
      await repository.findMaxVersion({
        courseOfferingId: offering.courseOfferingId,
        title: 'Rúbrica incremental',
      }),
    ).toBe(0);

    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica incremental',
      version: 1,
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica incremental',
      version: 3,
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: otherOffering.courseOfferingId,
      title: 'Rúbrica incremental',
      version: 9,
    });

    expect(
      await repository.findMaxVersion({
        courseOfferingId: offering.courseOfferingId,
        title: 'Rúbrica incremental',
      }),
    ).toBe(3);
  });

  it('locks the instrument row', async () => {
    const fixture = await createInstrumentFixture(prisma, { maxScore: 10 });

    const locked = await unitOfWork.run(async () => {
      const row = await repository.findByIdForUpdate(fixture.id);
      expect(row?.id).toBe(fixture.id);
      return repository.updateMaxScore({
        id: fixture.id,
        maxScore: 20,
        updatedBy: 'teacher-2',
      });
    });

    expect(locked?.maxScore).toBe(20);
    expect(locked?.updatedBy).toBe('teacher-2');
    expect(await repository.findByIdForUpdate('missing-instrument-id')).toBeNull();
  });

  it('updates the maximum score and audits actor fields', async () => {
    const fixture = await createInstrumentFixture(prisma, {
      maxScore: 0,
      createdBy: 'teacher-1',
    });

    const updated = await repository.updateMaxScore({
      id: fixture.id,
      maxScore: 20,
      updatedBy: 'teacher-2',
    });

    expect(updated).toMatchObject({
      id: fixture.id,
      maxScore: 20,
      createdBy: 'teacher-1',
      updatedBy: 'teacher-2',
    });
    expect(
      await repository.updateMaxScore({
        id: 'missing-instrument-id',
        maxScore: 15,
        updatedBy: 'teacher-2',
      }),
    ).toBeNull();
  });

  it('rejects an example that is not approved without course', async () => {
    await expect(
      prisma.instrument.create({
        data: {
          courseOfferingId: null,
          exampleCode: 'INS-INVALID-DRAFT',
          type: 'RUBRIC',
          title: 'Ejemplo inválido en borrador',
          version: 1,
          status: 'DRAFT',
          maxScore: 0,
          createdBy: null,
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects a negative maximum score', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    await expect(
      prisma.instrument.create({
        data: {
          courseOfferingId: offering.courseOfferingId,
          type: 'RUBRIC',
          title: 'Instrumento con puntaje negativo',
          version: 1,
          status: 'DRAFT',
          maxScore: -1,
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toThrow();
  });

  it('lists a course ordered by title and version with the criteria count', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const beta = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Beta',
      version: 1,
    });
    const alphaV1 = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Alpha',
      version: 1,
    });
    const alphaV2 = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Alpha',
      version: 2,
    });
    await createInstrumentCriterionFixture(prisma, { instrumentId: alphaV2.id, order: 1 });
    await createInstrumentCriterionFixture(prisma, { instrumentId: alphaV2.id, order: 2 });

    const page = await repository.listByCourseOffering({
      courseOfferingId: offering.courseOfferingId,
      page: 1,
      pageSize: 20,
    });

    expect(page.total).toBe(3);
    expect(page.items.map((item) => ({ id: item.id, criteriaCount: item.criteriaCount }))).toEqual([
      { id: alphaV2.id, criteriaCount: 2 },
      { id: alphaV1.id, criteriaCount: 0 },
      { id: beta.id, criteriaCount: 0 },
    ]);
  });

  it('lists only examples', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Instrumento de curso',
    });
    const ex = await createExampleInstrumentFixture(prisma, {
      exampleCode: 'INS-EX-LIST-1',
      title: 'Ejemplo listado',
    });

    const page = await repository.listExamples({ page: 1, pageSize: 20 });

    expect(page.items.some((item) => item.id === ex.id)).toBe(true);
    expect(page.items.every((item) => item.exampleCode !== null)).toBe(true);
  });

  it('paginates with a bounded page size', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'A',
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'B',
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'C',
    });

    const page2 = await repository.listByCourseOffering({
      courseOfferingId: offering.courseOfferingId,
      page: 2,
      pageSize: 2,
    });

    expect(page2.total).toBe(3);
    expect(page2.items.map((item) => item.title)).toEqual(['C']);
  });

  it('transitions status only when the current status matches the expected one', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica transición',
      status: 'DRAFT',
    });

    const missed = await repository.transitionStatus({
      id: instrument.id,
      from: 'PENDING_APPROVAL',
      to: 'APPROVED',
      updatedBy: 'chair-1',
    });
    expect(missed).toBeNull();

    const transitioned = await repository.transitionStatus({
      id: instrument.id,
      from: 'DRAFT',
      to: 'PENDING_APPROVAL',
      updatedBy: 'teacher-1',
    });
    expect(transitioned?.status).toBe('PENDING_APPROVAL');
    expect(transitioned?.updatedBy).toBe('teacher-1');
  }, 5_000);

  it('lists approved siblings with the same course and title excluding the given id', async () => {
    const offering = await createCourseOfferingFixture(prisma, { group: 'A' });
    const otherOffering = await createCourseOfferingFixture(prisma, {
      courseId: offering.courseId,
      semesterId: offering.semesterId,
      group: 'B',
    });

    const v1Approved = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica hermanos',
      version: 1,
      status: 'APPROVED',
    });
    const v2Draft = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica hermanos',
      version: 2,
      status: 'DRAFT',
    });
    const v3Pending = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica hermanos',
      version: 3,
      status: 'PENDING_APPROVAL',
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Otro título',
      version: 1,
      status: 'APPROVED',
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: otherOffering.courseOfferingId,
      title: 'Rúbrica hermanos',
      version: 1,
      status: 'APPROVED',
    });

    const siblings = await repository.listApprovedSiblings({
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica hermanos',
      excludeId: v3Pending.id,
    });

    expect(siblings.map((item) => item.id)).toEqual([v1Approved.id]);
    expect(v2Draft.status).toBe('DRAFT');
  }, 5_000);

  it('lists pending approval instruments ordered from oldest updatedAt with course and semester', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Borrador ignorado',
      status: 'DRAFT',
    });
    const first = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Primero pendiente',
      status: 'PENDING_APPROVAL',
    });
    const second = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Segundo pendiente',
      status: 'PENDING_APPROVAL',
    });

    await prisma.instrument.update({
      where: { id: first.id },
      data: { updatedAt: new Date('2026-12-01T10:00:00Z') },
    });
    await prisma.instrument.update({
      where: { id: second.id },
      data: { updatedAt: new Date('2026-12-02T10:00:00Z') },
    });

    const page = await repository.listPendingApproval({ page: 1, pageSize: 20 });

    expect(page.total).toBe(2);
    expect(page.items.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(page.items[0]?.courseName).toBeTruthy();
    expect(page.items[0]?.semesterCode).toBeTruthy();
  }, 5_000);
});
