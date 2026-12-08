import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCourseMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { MeasurementInvalidTransitionError } from '../../domain/errors/measurement-errors.js';
import { PrismaCourseMeasurementRepository } from './prisma-course-measurement-repository.js';

describe('PrismaCourseMeasurementRepository (PostgreSQL real, HU-058, T-058-24)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaCourseMeasurementRepository(unitOfWork);

  it('creates a measurement once, returns existing with created=false and finds by id or offering+instrument', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
    });

    const first = await repository.createIfAbsent({
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: 'teacher-1',
    });

    expect(first.created).toBe(true);
    expect(first.measurement).toMatchObject({
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      status: 'IN_PROGRESS',
      createdBy: 'teacher-1',
      updatedBy: null,
    });

    const second = await repository.createIfAbsent({
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: 'teacher-2',
    });

    expect(second.created).toBe(false);
    expect(second.measurement.id).toBe(first.measurement.id);

    const byId = await repository.findById(first.measurement.id);
    expect(byId).toEqual(first.measurement);

    const byPair = await repository.findByOfferingAndInstrument({
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
    });
    expect(byPair).toEqual(first.measurement);
  }, 10_000);

  it('locks row in findByIdForUpdate and enforces unique constraint and Restrict FK', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
    });

    const { measurement } = await repository.createIfAbsent({
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: 'teacher-1',
    });

    const locked = await unitOfWork.run(async () => {
      return repository.findByIdForUpdate(measurement.id);
    });
    expect(locked).toEqual(measurement);

    const missing = await unitOfWork.run(async () => {
      return repository.findByIdForUpdate('non-existent-id');
    });
    expect(missing).toBeNull();

    // Control de mecanismo: la restricción única rechaza un duplicado directo
    await expect(
      prisma.courseMeasurement.create({
        data: {
          courseOfferingId: offering.courseOfferingId,
          instrumentId: instrument.id,
          status: 'IN_PROGRESS',
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // FK Restrict impide borrar un instrumento que ya tiene medición
    await expect(
      prisma.instrument.delete({
        where: { id: instrument.id },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  }, 10_000);

  it('creates exactly one measurement under concurrent starts', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    for (let round = 0; round < 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        title: `Instrumento carrera ${round}`,
        status: 'APPROVED',
      });

      const results = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          repository.createIfAbsent({
            courseOfferingId: offering.courseOfferingId,
            instrumentId: instrument.id,
            actorId: `teacher-${round}-${index}`,
          }),
        ),
      );

      const createdCount = results.filter((result) => result.created).length;
      expect(createdCount).toBe(1);

      const distinctIds = new Set(results.map((result) => result.measurement.id));
      expect(distinctIds.size).toBe(1);

      const rowsCount = await prisma.courseMeasurement.count({
        where: {
          courseOfferingId: offering.courseOfferingId,
          instrumentId: instrument.id,
        },
      });
      expect(rowsCount).toBe(1);
    }
  }, 15_000);

  it('reports whether an instrument has a measurement', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const withoutMeasurement = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Sin medición',
      status: 'APPROVED',
    });
    const withMeasurement = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Con medición',
      status: 'APPROVED',
    });

    expect(await repository.hasMeasurementForInstrument(withoutMeasurement.id)).toBe(false);

    await repository.createIfAbsent({
      courseOfferingId: offering.courseOfferingId,
      instrumentId: withMeasurement.id,
      actorId: 'teacher-1',
    });

    expect(await repository.hasMeasurementForInstrument(withMeasurement.id)).toBe(true);
    expect(await repository.hasMeasurementForInstrument(withoutMeasurement.id)).toBe(false);
  }, 10_000);

  it('transitions only from the expected status', async () => {
    const measurement = await createCourseMeasurementFixture(prisma);
    const at = new Date('2026-05-10T10:00:00.000Z');

    const sent = await repository.transition({
      id: measurement.id,
      from: 'IN_PROGRESS',
      to: 'SENT',
      actorId: 'teacher-1',
      observations: null,
      submittedAt: at,
    });

    expect(sent).toMatchObject({
      status: 'SENT',
      updatedBy: 'teacher-1',
      observations: null,
      submittedAt: at,
      reviewedAt: null,
      parametersUsed: null,
    });

    await expect(
      repository.transition({
        id: measurement.id,
        from: 'IN_PROGRESS',
        to: 'SENT',
        actorId: 'teacher-2',
      }),
    ).rejects.toBeInstanceOf(MeasurementInvalidTransitionError);

    const unchanged = await repository.findById(measurement.id);
    expect(unchanged?.updatedBy).toBe('teacher-1');
  }, 5_000);

  it('keeps unspecified fields and stores the returned observations', async () => {
    const at = new Date('2026-05-10T10:00:00.000Z');
    const measurement = await createCourseMeasurementFixture(prisma, {
      status: 'SENT',
      submittedAt: at,
    });

    const returned = await repository.transition({
      id: measurement.id,
      from: 'SENT',
      to: 'IN_PROGRESS',
      actorId: 'president-1',
      observations: 'Revisar el criterio 2',
    });

    expect(returned).toMatchObject({
      status: 'IN_PROGRESS',
      observations: 'Revisar el criterio 2',
      submittedAt: at,
    });
  }, 5_000);

  it('stores the snapshot as json', async () => {
    const measurement = await createCourseMeasurementFixture(prisma, {
      status: 'SENT',
      submittedAt: new Date('2026-05-10T10:00:00.000Z'),
    });
    const reviewedAt = new Date('2026-05-11T09:00:00.000Z');

    const reviewed = await repository.transition({
      id: measurement.id,
      from: 'SENT',
      to: 'REVIEWED',
      actorId: 'president-1',
      parametersUsed: { META_AG: 70, UMBRAL_LOGRADO: 14 },
      reviewedAt,
    });

    expect(reviewed.status).toBe('REVIEWED');
    expect(reviewed.reviewedAt).toEqual(reviewedAt);
    expect(reviewed.parametersUsed).toEqual({ META_AG: 70, UMBRAL_LOGRADO: 14 });

    const reloaded = await repository.findById(measurement.id);
    expect(reloaded?.parametersUsed).toEqual({ META_AG: 70, UMBRAL_LOGRADO: 14 });
  }, 5_000);

  it('lists sent measurements oldest first', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const create = async (
      status: 'IN_PROGRESS' | 'SENT' | 'REVIEWED',
      submittedAt: Date | null,
    ) => {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        status: 'APPROVED',
      });
      return createCourseMeasurementFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        instrumentId: instrument.id,
        status,
        submittedAt,
      });
    };
    const newer = await create('SENT', new Date('2026-05-12T10:00:00.000Z'));
    const older = await create('SENT', new Date('2026-05-10T10:00:00.000Z'));
    await create('IN_PROGRESS', null);
    await create('REVIEWED', new Date('2026-05-09T10:00:00.000Z'));

    const page = await repository.listPendingReview({ page: 1, pageSize: 10 });

    expect(page.total).toBe(2);
    expect(page.items.map((item) => item.id)).toEqual([older.id, newer.id]);
    expect(page.items[0]).toMatchObject({
      courseOfferingId: older.courseOfferingId,
      instrumentId: older.instrumentId,
    });
    expect(page.items[0]?.courseName.length).toBeGreaterThan(0);

    const second = await repository.listPendingReview({ page: 2, pageSize: 1 });
    expect(second.items.map((item) => item.id)).toEqual([newer.id]);
    expect(second.total).toBe(2);
  }, 5_000);
});
