import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';

describe('PrismaInstrumentCourseReader (PostgreSQL real, HU-055, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const reader = new PrismaInstrumentCourseReader(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('reads the course offering with its course, semester and teacher', async () => {
    const teacher = await createTeacherFixture(prisma);
    const course = await createCourseFixture(prisma, { name: 'Tesis II' });
    const semester = await createSemesterFixture(prisma, { code: '2026-I' });
    const offering = await createCourseOfferingFixture(prisma, {
      courseId: course.courseId,
      semesterId: semester.semesterId,
      teacherId: teacher.teacherId,
    });

    const found = await reader.findCourseOffering(offering.courseOfferingId);

    expect(found).toEqual({
      id: offering.courseOfferingId,
      courseId: course.courseId,
      courseName: 'Tesis II',
      semesterId: semester.semesterId,
      semesterCode: '2026-I',
      teacherId: teacher.teacherId,
    });
  });

  it('returns null for an unknown offering', async () => {
    expect(await reader.findCourseOffering('unknown-offering-id')).toBeNull();
  });
});
