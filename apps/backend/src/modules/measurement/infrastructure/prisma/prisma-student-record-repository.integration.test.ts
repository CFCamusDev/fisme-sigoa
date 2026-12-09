import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCourseMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { createStudentFixture } from '../../../../test/factories/students.js';
import { PrismaStudentRecordRepository } from './prisma-student-record-repository.js';

describe('PrismaStudentRecordRepository (PostgreSQL real, HU-058, T-058-25)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaStudentRecordRepository(unitOfWork);

  it('creates one record per student without duplicates', async () => {
    const measurement = await createCourseMeasurementFixture(prisma);
    const s1 = await createStudentFixture(prisma);
    const s2 = await createStudentFixture(prisma);
    const s3 = await createStudentFixture(prisma);

    expect(
      await repository.createMissing({
        measurementId: measurement.id,
        studentIds: [],
        actorId: 'teacher-1',
      }),
    ).toBe(0);

    const firstCount = await repository.createMissing({
      measurementId: measurement.id,
      studentIds: [s1.studentId, s2.studentId],
      actorId: 'teacher-1',
    });
    expect(firstCount).toBe(2);

    const secondCount = await repository.createMissing({
      measurementId: measurement.id,
      studentIds: [s1.studentId, s2.studentId, s3.studentId],
      actorId: 'teacher-1',
    });
    expect(secondCount).toBe(1);

    const listed = await repository.listByMeasurement(measurement.id);
    expect(listed).toHaveLength(3);
    expect(listed.map((r) => r.studentId)).toEqual(
      expect.arrayContaining([s1.studentId, s2.studentId, s3.studentId]),
    );
    for (const record of listed) {
      expect(record.status).toBe('PENDING');
      expect(record.notEvaluatedReason).toBeNull();
      expect(record.notEvaluatedDetail).toBeNull();
    }
  }, 10_000);

  it('finds, locks for update, and updates status and not-evaluated fields', async () => {
    const measurement = await createCourseMeasurementFixture(prisma);
    const student = await createStudentFixture(prisma);

    await repository.createMissing({
      measurementId: measurement.id,
      studentIds: [student.studentId],
      actorId: 'teacher-1',
    });

    const found = await repository.findByMeasurementAndStudent({
      measurementId: measurement.id,
      studentId: student.studentId,
    });
    expect(found).not.toBeNull();

    const locked = await unitOfWork.run(async () => {
      return repository.findByMeasurementAndStudentForUpdate({
        measurementId: measurement.id,
        studentId: student.studentId,
      });
    });
    expect(locked).toEqual(found);

    const updatedNotEval = await repository.update(found!.id, {
      status: 'NOT_EVALUATED',
      notEvaluatedReason: 'OTHER',
      notEvaluatedDetail: 'Licencia médica',
      teacherComment: 'Justificado',
      updatedBy: 'teacher-2',
    });
    expect(updatedNotEval).toMatchObject({
      id: found!.id,
      status: 'NOT_EVALUATED',
      notEvaluatedReason: 'OTHER',
      notEvaluatedDetail: 'Licencia médica',
      teacherComment: 'Justificado',
      updatedBy: 'teacher-2',
    });

    const updatedEvaluated = await repository.update(found!.id, {
      status: 'EVALUATED',
      notEvaluatedReason: null,
      notEvaluatedDetail: null,
      teacherComment: 'Evaluación regularizada',
      updatedBy: 'teacher-2',
    });
    expect(updatedEvaluated).toMatchObject({
      id: found!.id,
      status: 'EVALUATED',
      notEvaluatedReason: null,
      notEvaluatedDetail: null,
      teacherComment: 'Evaluación regularizada',
    });

    const missingUpdate = await repository.update('non-existent-id', {
      status: 'PENDING',
      notEvaluatedReason: null,
      notEvaluatedDetail: null,
      teacherComment: null,
      updatedBy: 'teacher-2',
    });
    expect(missingUpdate).toBeNull();
  }, 10_000);

  it('enforces database CHECK constraints and unique constraint on student_records', async () => {
    const measurement = await createCourseMeasurementFixture(prisma);
    const s1 = await createStudentFixture(prisma);
    const s2 = await createStudentFixture(prisma);

    // NOT_EVALUATED sin motivo
    await expect(
      prisma.studentRecord.create({
        data: {
          measurementId: measurement.id,
          studentId: s1.studentId,
          status: 'NOT_EVALUATED',
          notEvaluatedReason: null,
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toThrow();

    // PENDING con motivo
    await expect(
      prisma.studentRecord.create({
        data: {
          measurementId: measurement.id,
          studentId: s1.studentId,
          status: 'PENDING',
          notEvaluatedReason: 'DID_NOT_SUBMIT',
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toThrow();

    // OTHER sin detalle o solo espacios
    await expect(
      prisma.studentRecord.create({
        data: {
          measurementId: measurement.id,
          studentId: s1.studentId,
          status: 'NOT_EVALUATED',
          notEvaluatedReason: 'OTHER',
          notEvaluatedDetail: '   ',
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toThrow();

    // Detalle presente con motivo distinto de OTHER
    await expect(
      prisma.studentRecord.create({
        data: {
          measurementId: measurement.id,
          studentId: s1.studentId,
          status: 'NOT_EVALUATED',
          notEvaluatedReason: 'DISABLED',
          notEvaluatedDetail: 'No debe permitirse',
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toThrow();

    // Control de mecanismo: duplicado manual rechazado por restricción única (P2002)
    await prisma.studentRecord.create({
      data: {
        measurementId: measurement.id,
        studentId: s2.studentId,
        status: 'PENDING',
        createdBy: 'teacher-1',
      },
    });

    await expect(
      prisma.studentRecord.create({
        data: {
          measurementId: measurement.id,
          studentId: s2.studentId,
          status: 'PENDING',
          createdBy: 'teacher-1',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  }, 10_000);

  it('creates each student record once under concurrent loads', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    for (let round = 0; round < 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        title: `Instrumento registro ${round}`,
        status: 'APPROVED',
      });
      const measurement = await createCourseMeasurementFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        instrumentId: instrument.id,
      });
      const s1 = await createStudentFixture(prisma);
      const s2 = await createStudentFixture(prisma);
      const s3 = await createStudentFixture(prisma);
      const studentIds = [s1.studentId, s2.studentId, s3.studentId];

      const counts = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          repository.createMissing({
            measurementId: measurement.id,
            studentIds,
            actorId: `teacher-${round}-${index}`,
          }),
        ),
      );

      const totalCreated = counts.reduce((acc, count) => acc + count, 0);
      expect(totalCreated).toBe(studentIds.length);

      const rowsCount = await prisma.studentRecord.count({
        where: { measurementId: measurement.id },
      });
      expect(rowsCount).toBe(studentIds.length);
    }
  }, 15_000);
});
