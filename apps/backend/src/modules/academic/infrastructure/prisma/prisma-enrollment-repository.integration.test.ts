import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createStudentFixture } from '../../../../test/factories/students.js';
import { PrismaEnrollmentRepository } from './prisma-enrollment-repository.js';

describe('PrismaEnrollmentRepository (integration)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaEnrollmentRepository(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates enrollments, ignores duplicates in createMany, and lists student ids by offering', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const student1 = await createStudentFixture(prisma, {
      code: 'TST-1001',
      fullName: 'Estudiante 1 Prueba',
    });
    const student2 = await createStudentFixture(prisma, {
      code: 'TST-1002',
      fullName: 'Estudiante 2 Prueba',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    const first = await repository.create({
      courseOfferingId: offering.courseOfferingId,
      studentId: student1.studentId,
      actorId: 'actor-1',
      now,
    });

    expect(first).toMatchObject({
      courseOfferingId: offering.courseOfferingId,
      student: {
        id: student1.studentId,
        code: 'TST-1001',
        fullName: 'Estudiante 1 Prueba',
      },
      status: 'ACTIVE',
      suggestedNotEvaluatedReason: null,
    });

    const createdMany = await repository.createMany([
      {
        courseOfferingId: offering.courseOfferingId,
        studentId: student1.studentId,
        actorId: 'actor-1',
        now,
      },
      {
        courseOfferingId: offering.courseOfferingId,
        studentId: student2.studentId,
        actorId: 'actor-1',
        now,
      },
    ]);
    expect(createdMany).toBe(1);

    const studentIds = await repository.listStudentIdsByOffering(offering.courseOfferingId);
    expect([...studentIds].sort()).toEqual([student1.studentId, student2.studentId].sort());
  }, 5_000);

  it('finds by id for update and updates status with suggested reason', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const student = await createStudentFixture(prisma, {
      code: 'TST-1003',
      fullName: 'Estudiante 3 Prueba',
      dni: '50000003',
      email: 'est3@example.test',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    expect(await repository.findByIdForUpdate('enr-missing')).toBeNull();

    const created = await repository.create({
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      actorId: 'actor-1',
      now,
    });

    const found = await uow.run(() => repository.findByIdForUpdate(created.id));
    expect(found?.id).toBe(created.id);
    expect(found?.student).not.toHaveProperty('dni');
    expect(found?.student).not.toHaveProperty('email');

    const later = new Date('2026-06-02T12:00:00.000Z');
    const disabled = await repository.updateStatus({
      id: created.id,
      status: 'DISABLED',
      actorId: 'actor-2',
      now: later,
    });

    expect(disabled).toMatchObject({
      id: created.id,
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
      updatedAt: later,
    });
    expect(disabled.student).not.toHaveProperty('dni');
    expect(disabled.student).not.toHaveProperty('email');
  }, 5_000);

  it('lists enrollments ordered by student fullName and paginated without personal data', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const studentZ = await createStudentFixture(prisma, {
      code: 'TST-1010',
      fullName: 'Zavaleta Ana Prueba',
      dni: '50000010',
      email: 'zavaleta@example.test',
    });
    const studentA = await createStudentFixture(prisma, {
      code: 'TST-1011',
      fullName: 'Alvarez Luis Prueba',
      dni: '50000011',
      email: 'alvarez@example.test',
    });
    const studentM = await createStudentFixture(prisma, {
      code: 'TST-1012',
      fullName: 'Mendoza Carla Prueba',
      dni: '50000012',
      email: 'mendoza@example.test',
    });
    const now = new Date('2026-06-01T12:00:00.000Z');

    await repository.createMany([
      {
        courseOfferingId: offering.courseOfferingId,
        studentId: studentZ.studentId,
        actorId: 'a',
        now,
      },
      {
        courseOfferingId: offering.courseOfferingId,
        studentId: studentA.studentId,
        actorId: 'a',
        now,
      },
      {
        courseOfferingId: offering.courseOfferingId,
        studentId: studentM.studentId,
        actorId: 'a',
        now,
      },
    ]);

    const page1 = await repository.listByOffering({
      courseOfferingId: offering.courseOfferingId,
      page: 1,
      pageSize: 2,
    });
    const page2 = await repository.listByOffering({
      courseOfferingId: offering.courseOfferingId,
      page: 2,
      pageSize: 2,
    });

    expect(page1.total).toBe(3);
    expect(page1.items.map((item) => item.student.fullName)).toEqual([
      'Alvarez Luis Prueba',
      'Mendoza Carla Prueba',
    ]);
    expect(page2.total).toBe(3);
    expect(page2.items.map((item) => item.student.fullName)).toEqual(['Zavaleta Ana Prueba']);
    expect(page1.items[0]?.student).not.toHaveProperty('dni');
    expect(page1.items[0]?.student).not.toHaveProperty('email');
  }, 5_000);

  it('enforces uniqueness on (courseOfferingId, studentId)', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const student = await createStudentFixture(prisma, { code: 'TST-1020' });
    const now = new Date('2026-06-01T12:00:00.000Z');

    await repository.create({
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      actorId: 'actor-1',
      now,
    });

    await expect(
      repository.create({
        courseOfferingId: offering.courseOfferingId,
        studentId: student.studentId,
        actorId: 'actor-1',
        now,
      }),
    ).rejects.toThrow();
  }, 5_000);
});
