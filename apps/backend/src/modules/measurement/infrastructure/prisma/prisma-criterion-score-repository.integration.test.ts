import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createCourseMeasurementFixture,
  createCriterionScoreFixture,
  createStudentRecordFixture,
} from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { createStudentFixture } from '../../../../test/factories/students.js';
import { PrismaCriterionScoreRepository } from './prisma-criterion-score-repository.js';

describe('PrismaCriterionScoreRepository (PostgreSQL real, HU-058, T-058-26)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaCriterionScoreRepository(unitOfWork);

  it('keeps partial scores and updates existing ones without losing untouched criteria', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
    });
    const c1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    const c2 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
    });
    const l1Low = await createCriterionLevelFixture(prisma, {
      criterionId: c1.id,
      order: 1,
      score: 5,
    });
    const l1High = await createCriterionLevelFixture(prisma, {
      criterionId: c1.id,
      order: 2,
      score: 10,
    });
    const l2High = await createCriterionLevelFixture(prisma, {
      criterionId: c2.id,
      order: 1,
      score: 10,
    });

    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
    });
    const record = await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
    });

    await repository.upsertMany(record.id, [{ criterionId: c1.id, levelId: l1Low.id, score: 5 }]);

    const afterFirstSave = await repository.listByRecord(record.id);
    expect(afterFirstSave).toHaveLength(1);
    expect(afterFirstSave[0]).toMatchObject({
      recordId: record.id,
      criterionId: c1.id,
      levelId: l1Low.id,
      score: 5,
    });

    // Actualiza c1 y agrega c2 sin perder el estado previo
    await repository.upsertMany(record.id, [
      { criterionId: c1.id, levelId: l1High.id, score: 10 },
      { criterionId: c2.id, levelId: l2High.id, score: 10 },
    ]);

    const afterSecondSave = await repository.listByRecord(record.id);
    expect(afterSecondSave).toHaveLength(2);
    expect(afterSecondSave.find((s) => s.criterionId === c1.id)).toMatchObject({
      levelId: l1High.id,
      score: 10,
    });
    expect(afterSecondSave.find((s) => s.criterionId === c2.id)).toMatchObject({
      levelId: l2High.id,
      score: 10,
    });
  }, 10_000);

  it('deletes by criteria or all by record, and lists by multiple records', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
    });
    const c1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    const c2 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
    });
    const l1 = await createCriterionLevelFixture(prisma, { criterionId: c1.id, score: 8 });
    const l2 = await createCriterionLevelFixture(prisma, { criterionId: c2.id, score: 12 });

    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
    });
    const s1 = await createStudentFixture(prisma);
    const s2 = await createStudentFixture(prisma);
    const r1 = await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: s1.studentId,
    });
    const r2 = await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: s2.studentId,
    });

    await createCriterionScoreFixture(prisma, {
      recordId: r1.id,
      criterionId: c1.id,
      levelId: l1.id,
      score: 8,
    });
    await createCriterionScoreFixture(prisma, {
      recordId: r1.id,
      criterionId: c2.id,
      levelId: l2.id,
      score: 12,
    });
    await createCriterionScoreFixture(prisma, {
      recordId: r2.id,
      criterionId: c1.id,
      levelId: l1.id,
      score: 8,
    });

    expect(await repository.listByRecords([])).toEqual([]);
    expect(await repository.listByRecords([r1.id, r2.id])).toHaveLength(3);

    expect(await repository.deleteByCriteria(r1.id, [])).toBe(0);
    expect(await repository.deleteByCriteria(r1.id, [c1.id])).toBe(1);
    expect(await repository.listByRecord(r1.id)).toHaveLength(1);

    expect(await repository.deleteAllByRecord(r1.id)).toBe(1);
    expect(await repository.listByRecord(r1.id)).toHaveLength(0);
    expect(await repository.listByRecord(r2.id)).toHaveLength(1);
  }, 10_000);

  it('enforces Restrict FKs and non-negative score CHECK constraint', async () => {
    const scoreRow = await createCriterionScoreFixture(prisma, { score: 15 });

    await expect(
      prisma.studentRecord.delete({ where: { id: scoreRow.recordId } }),
    ).rejects.toMatchObject({ code: 'P2003' });

    await expect(
      prisma.criterionLevel.delete({ where: { id: scoreRow.levelId } }),
    ).rejects.toMatchObject({ code: 'P2003' });

    await expect(
      prisma.instrumentCriterion.delete({ where: { id: scoreRow.criterionId } }),
    ).rejects.toMatchObject({ code: 'P2003' });

    const existingRecord = await prisma.studentRecord.findUniqueOrThrow({
      where: { id: scoreRow.recordId },
    });
    const r2 = await createStudentRecordFixture(prisma, {
      measurementId: existingRecord.measurementId,
    });
    await expect(
      prisma.criterionScore.create({
        data: {
          recordId: r2.id,
          criterionId: scoreRow.criterionId,
          levelId: scoreRow.levelId,
          score: -1,
        },
      }),
    ).rejects.toThrow();
  }, 10_000);
});
