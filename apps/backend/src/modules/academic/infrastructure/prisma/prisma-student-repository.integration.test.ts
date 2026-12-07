import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import {
  createEnrollmentFixture,
  createStudentFixture,
} from '../../../../test/factories/students.js';
import { StudentCodeAlreadyExistsError } from '../../domain/errors/student-code-already-exists-error.js';
import { StudentDniAlreadyExistsError } from '../../domain/errors/student-dni-already-exists-error.js';
import { PrismaEnrollmentRepository } from './prisma-enrollment-repository.js';
import { PrismaStudentRepository } from './prisma-student-repository.js';

describe('PrismaStudentRepository (integration)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaStudentRepository(uow);
  const enrollmentRepository = new PrismaEnrollmentRepository(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates only the missing students and finds the rest by code', async () => {
    await createStudentFixture(prisma, {
      code: 'TST-0001',
      fullName: 'Estudiante 1 Prueba',
      dni: '10000001',
      email: 'est1@example.test',
    });

    const now = new Date('2026-06-01T12:00:00.000Z');
    const createdCount = await repository.createManyIgnoringDuplicates([
      {
        code: 'TST-0001',
        fullName: 'Estudiante 1 Duplicado',
        dni: '10000001',
        email: null,
        actorId: 'actor-1',
        now,
      },
      {
        code: 'TST-0002',
        fullName: 'Estudiante 2 Prueba',
        dni: null,
        email: null,
        actorId: 'actor-1',
        now,
      },
    ]);

    expect(createdCount).toBe(1);

    const found = await repository.findByCodes(['TST-0001', 'TST-0002', 'TST-9999']);
    expect(found).toHaveLength(2);
    expect(found.map((item) => item.code).sort()).toEqual(['TST-0001', 'TST-0002']);
    expect(found.find((item) => item.code === 'TST-0001')?.fullName).toBe('Estudiante 1 Prueba');
  }, 5_000);

  it('finds students in batch by DNIs and returns empty arrays for empty inputs', async () => {
    expect(await repository.findByCodes([])).toEqual([]);
    expect(await repository.findByDnis([])).toEqual([]);
    expect(await repository.createManyIgnoringDuplicates([])).toBe(0);

    await createStudentFixture(prisma, {
      code: 'TST-0010',
      fullName: 'Estudiante 10 Prueba',
      dni: '20000010',
      email: null,
    });
    await createStudentFixture(prisma, {
      code: 'TST-0011',
      fullName: 'Estudiante 11 Prueba',
      dni: '20000011',
      email: 'est11@example.test',
    });

    const byDnis = await repository.findByDnis(['20000010', '20000011', '99999999']);
    expect(byDnis).toHaveLength(2);
    expect(byDnis.map((item) => item.code).sort()).toEqual(['TST-0010', 'TST-0011']);
  }, 5_000);

  it('maps P2002 unique violations on code and dni to typed domain errors', async () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    await repository.create({
      code: 'TST-0020',
      fullName: 'Estudiante 20 Prueba',
      dni: '30000020',
      email: null,
      actorId: 'actor-1',
      now,
    });

    await expect(
      repository.create({
        code: 'TST-0020',
        fullName: 'Estudiante Duplicado',
        dni: '30000021',
        email: null,
        actorId: 'actor-1',
        now,
      }),
    ).rejects.toThrow(StudentCodeAlreadyExistsError);

    await expect(
      repository.create({
        code: 'TST-0021',
        fullName: 'Estudiante DNI Duplicado',
        dni: '30000020',
        email: null,
        actorId: 'actor-1',
        now,
      }),
    ).rejects.toThrow(StudentDniAlreadyExistsError);
  }, 5_000);

  it('never exposes dni or email in enrollment reading views', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const student = await createStudentFixture(prisma, {
      code: 'TST-0030',
      fullName: 'Estudiante 30 Prueba',
      dni: '40000030',
      email: 'est30@example.test',
    });
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
    });

    const page = await enrollmentRepository.listByOffering({
      courseOfferingId: offering.courseOfferingId,
      page: 1,
      pageSize: 20,
    });

    expect(page.total).toBe(1);
    expect(page.items[0]?.student).toEqual({
      id: student.studentId,
      code: 'TST-0030',
      fullName: 'Estudiante 30 Prueba',
    });
    expect(page.items[0]?.student).not.toHaveProperty('dni');
    expect(page.items[0]?.student).not.toHaveProperty('email');
  }, 5_000);
});
