import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { CourseOfferingAlreadyExistsError } from '../../domain/errors/course-offering-already-exists-error.js';
import { PrismaCourseOfferingRepository } from './prisma-course-offering-repository.js';
import { PrismaSemesterReader } from './prisma-semester-reader.js';
import { PrismaTeacherDirectory } from './prisma-teacher-directory.js';

describe('PrismaCourseOfferingRepository (integration)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaCourseOfferingRepository(uow);
  const semesterReader = new PrismaSemesterReader(uow);
  const teacherDirectory = new PrismaTeacherDirectory(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates an offering without teacher and handles teacher without secondSurname', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-repo-1',
    });
    const { courseId } = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-301',
      name: 'Gobierno de TI',
    });
    const { semesterId, code: semesterCode } = await createSemesterFixture(prisma, {
      code: '2026-II',
    });
    const { teacherId } = await createTeacherFixture(prisma, {
      names: 'Ana',
      firstSurname: 'Torres',
      secondSurname: null,
    });
    const now = new Date('2026-08-01T10:00:00.000Z');

    const unassigned = await repository.create({
      courseId,
      semesterId,
      semesterCode,
      group: 'A',
      teacherId: null,
      actorId: 'actor-1',
      now,
    });

    expect(unassigned).toMatchObject({
      course: { id: courseId, code: 'SI-301', name: 'Gobierno de TI' },
      semester: { id: semesterId, code: '2026-II' },
      group: 'A',
      teacher: null,
      updatedAt: now,
    });

    const assigned = await repository.create({
      courseId,
      semesterId,
      semesterCode,
      group: 'B',
      teacherId,
      actorId: 'actor-1',
      now,
    });

    expect(assigned.teacher).toEqual({
      id: teacherId,
      fullName: 'Ana Torres',
    });
  }, 5_000);

  it('rejects duplicate course, semester and group with CourseOfferingAlreadyExistsError', async () => {
    const { courseId } = await createCourseFixture(prisma);
    const { semesterId, code: semesterCode } = await createSemesterFixture(prisma);
    const now = new Date('2026-08-01T10:00:00.000Z');

    await repository.create({
      courseId,
      semesterId,
      semesterCode,
      group: 'A',
      teacherId: null,
      actorId: 'actor-1',
      now,
    });

    await expect(
      repository.create({
        courseId,
        semesterId,
        semesterCode,
        group: 'A',
        teacherId: null,
        actorId: 'actor-1',
        now,
      }),
    ).rejects.toBeInstanceOf(CourseOfferingAlreadyExistsError);
  }, 5_000);

  it('locks and updates teacher with findByIdForUpdate and assignTeacher', async () => {
    const { courseId } = await createCourseFixture(prisma);
    const { semesterId, code: semesterCode } = await createSemesterFixture(prisma);
    const { teacherId, fullName } = await createTeacherFixture(prisma, {
      names: 'Carlos',
      firstSurname: 'Mendoza',
      secondSurname: 'Ruiz',
    });
    const now = new Date('2026-08-01T10:00:00.000Z');
    const later = new Date('2026-08-02T12:00:00.000Z');

    const created = await repository.create({
      courseId,
      semesterId,
      semesterCode,
      group: 'A',
      teacherId: null,
      actorId: 'actor-1',
      now,
    });

    const missing = await uow.run(() => repository.findByIdForUpdate('non-existent'));
    expect(missing).toBeNull();
    expect(await repository.findById('non-existent')).toBeNull();

    const foundById = await repository.findById(created.id);
    expect(foundById?.id).toBe(created.id);
    expect(foundById?.group).toBe('A');

    const updated = await uow.run(async () => {
      const locked = await repository.findByIdForUpdate(created.id);
      expect(locked?.id).toBe(created.id);
      return repository.assignTeacher({
        id: created.id,
        teacherId,
        actorId: 'actor-2',
        now: later,
      });
    });

    expect(updated.teacher).toEqual({ id: teacherId, fullName });
    expect(updated.updatedAt).toEqual(later);
  }, 5_000);

  it('lists the offerings of a teacher and does not list offerings of another teacher', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-repo-mine',
    });
    const courseA = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-201',
      name: 'Gobierno de TI',
    });
    const courseB = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-101',
      name: 'Algoritmos',
    });
    const semOld = await createSemesterFixture(prisma, {
      code: '2026-I',
      startDate: new Date('2026-03-01T00:00:00.000Z'),
      endDate: new Date('2026-07-15T00:00:00.000Z'),
    });
    const semNew = await createSemesterFixture(prisma, {
      code: '2026-II',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-12-15T00:00:00.000Z'),
    });
    const teacher1 = await createTeacherFixture(prisma);
    const teacher2 = await createTeacherFixture(prisma);
    const now = new Date('2026-08-01T10:00:00.000Z');

    await repository.create({
      courseId: courseA.courseId,
      semesterId: semNew.semesterId,
      semesterCode: semNew.code,
      group: 'A',
      teacherId: teacher1.teacherId,
      actorId: 'actor-1',
      now,
    });
    await repository.create({
      courseId: courseB.courseId,
      semesterId: semOld.semesterId,
      semesterCode: semOld.code,
      group: 'A',
      teacherId: teacher1.teacherId,
      actorId: 'actor-1',
      now,
    });
    await repository.create({
      courseId: courseB.courseId,
      semesterId: semNew.semesterId,
      semesterCode: semNew.code,
      group: 'B',
      teacherId: teacher2.teacherId,
      actorId: 'actor-1',
      now,
    });

    const mineAll = await repository.listMine({
      teacherId: teacher1.teacherId,
      page: 1,
      pageSize: 10,
    });
    expect(mineAll.total).toBe(2);
    expect(mineAll.items.map((item) => item.semester.code)).toEqual(['2026-II', '2026-I']);
    expect(mineAll.items.every((item) => item.teacher?.id === teacher1.teacherId)).toBe(true);

    const mineFiltered = await repository.listMine({
      teacherId: teacher1.teacherId,
      semesterId: semNew.semesterId,
      page: 1,
      pageSize: 10,
    });
    expect(mineFiltered.total).toBe(1);
    expect(mineFiltered.items[0]?.course.code).toBe('SI-201');

    const otherTeacher = await repository.listMine({
      teacherId: teacher2.teacherId,
      semesterId: semOld.semesterId,
      page: 1,
      pageSize: 10,
    });
    expect(otherTeacher.total).toBe(0);
    expect(otherTeacher.items).toEqual([]);
  }, 5_000);

  it('lists offerings by semester ordered by course code and group', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-repo-sem',
    });
    const c1 = await createCourseFixture(prisma, { studyPlanId, code: 'SI-200', name: 'Sistemas' });
    const c2 = await createCourseFixture(prisma, { studyPlanId, code: 'SI-100', name: 'Intro' });
    const { semesterId, code: semesterCode } = await createSemesterFixture(prisma);
    const now = new Date('2026-08-01T10:00:00.000Z');

    await repository.create({
      courseId: c1.courseId,
      semesterId,
      semesterCode,
      group: 'A',
      teacherId: null,
      actorId: 'a',
      now,
    });
    await repository.create({
      courseId: c2.courseId,
      semesterId,
      semesterCode,
      group: 'B',
      teacherId: null,
      actorId: 'a',
      now,
    });
    await repository.create({
      courseId: c2.courseId,
      semesterId,
      semesterCode,
      group: 'A',
      teacherId: null,
      actorId: 'a',
      now,
    });

    const page1 = await repository.listBySemester({ semesterId, page: 1, pageSize: 2 });
    expect(page1.total).toBe(3);
    expect(page1.items.map((i) => `${i.course.code}-${i.group}`)).toEqual(['SI-100-A', 'SI-100-B']);
  }, 5_000);

  it('resolves semester and validates assignable teachers', async () => {
    const { semesterId, code } = await createSemesterFixture(prisma, { code: '2027-I' });
    expect(await semesterReader.findById(semesterId)).toEqual({ id: semesterId, code });
    expect(await semesterReader.findById('missing-semester')).toBeNull();

    const activeTeacher = await createTeacherFixture(prisma, {
      names: 'Lucía',
      firstSurname: 'Alarcón',
      secondSurname: 'Vega',
      status: 'ACTIVE',
      roleCode: 'TEACHER',
    });
    const inactiveTeacher = await createTeacherFixture(prisma, {
      status: 'INACTIVE',
      roleCode: 'TEACHER',
    });
    const nonTeacher = await createTeacherFixture(prisma, {
      status: 'ACTIVE',
      roleCode: 'ADMINISTRATOR',
    });

    expect(await teacherDirectory.isAssignable(activeTeacher.teacherId)).toBe(true);
    expect(await teacherDirectory.isAssignable(inactiveTeacher.teacherId)).toBe(false);
    expect(await teacherDirectory.isAssignable(nonTeacher.teacherId)).toBe(false);

    const listed = await teacherDirectory.listAssignable({ page: 1, pageSize: 20 });
    expect(listed.items.map((t) => t.id)).toContain(activeTeacher.teacherId);
    expect(listed.items.map((t) => t.id)).not.toContain(inactiveTeacher.teacherId);
    expect(listed.items.map((t) => t.id)).not.toContain(nonTeacher.teacherId);
  }, 5_000);
});
