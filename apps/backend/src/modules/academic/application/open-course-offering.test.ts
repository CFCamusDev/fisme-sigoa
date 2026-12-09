import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Course } from '../domain/entities/course.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import {
  CourseNotFoundError,
  CourseOfferingAlreadyExistsError,
  SemesterNotFoundError,
  TeacherNotAssignableError,
} from '../domain/errors/index.js';
import type {
  CourseOfferingRepository,
  CourseRepository,
  SemesterReader,
  StudyPlanPermissionChecker,
  TeacherDirectory,
} from '../domain/ports/index.js';
import { OpenCourseOfferingUseCase } from './open-course-offering.js';

describe('OpenCourseOfferingUseCase', () => {
  let courseRepository: MockProxy<CourseRepository>;
  let semesterReader: MockProxy<SemesterReader>;
  let teacherDirectory: MockProxy<TeacherDirectory>;
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: OpenCourseOfferingUseCase;

  const FIXED_NOW = new Date('2026-08-01T10:00:00.000Z');
  const COURSE: Course = {
    id: 'course-1',
    studyPlanId: 'sp-1',
    cycle: 6,
    code: 'SI-301',
    name: 'Gobierno de TI',
    credits: 4,
    createdBy: 'actor-0',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    courseRepository = mock<CourseRepository>();
    semesterReader = mock<SemesterReader>();
    teacherDirectory = mock<TeacherDirectory>();
    courseOfferingRepository = mock<CourseOfferingRepository>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    courseRepository.findById.mockResolvedValue(COURSE);
    semesterReader.findById.mockResolvedValue({ id: 'sem-1', code: '2026-II' });
    teacherDirectory.isAssignable.mockResolvedValue(true);
    auditLogger.log.mockResolvedValue(undefined);

    courseOfferingRepository.create.mockImplementation(async (input) => {
      const view: CourseOfferingView = {
        id: input.id ?? 'off-1',
        course: {
          id: COURSE.id,
          code: COURSE.code,
          name: COURSE.name,
          cycle: COURSE.cycle,
          credits: COURSE.credits,
        },
        semester: {
          id: input.semesterId,
          code: input.semesterCode,
        },
        group: input.group,
        teacher: input.teacherId ? { id: input.teacherId, fullName: 'Ana Torres' } : null,
        updatedAt: input.now,
      };
      return view;
    });

    useCase = new OpenCourseOfferingUseCase({
      courseRepository,
      semesterReader,
      teacherDirectory,
      courseOfferingRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('opens a course offering with normalized group and audits CREATE', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      courseId: 'course-1',
      semesterId: 'sem-1',
      group: ' b1 ',
      teacherId: 'teacher-1',
      ip: '127.0.0.1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(courseOfferingRepository.create).toHaveBeenCalledWith({
      courseId: 'course-1',
      semesterId: 'sem-1',
      semesterCode: '2026-II',
      group: 'B1',
      teacherId: 'teacher-1',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'CourseOffering',
      entityId: 'off-1',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: null,
      after: {
        id: 'off-1',
        courseId: 'course-1',
        semesterId: 'sem-1',
        group: 'B1',
        teacherId: 'teacher-1',
      },
    });
    expect(result).toEqual({
      id: 'off-1',
      course: {
        id: 'course-1',
        code: 'SI-301',
        name: 'Gobierno de TI',
        cycle: 6,
        credits: 4,
      },
      semester: { id: 'sem-1', code: '2026-II' },
      group: 'B1',
      teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
      updatedAt: FIXED_NOW.toISOString(),
    });
  });

  it('defaults group to A and allows omitting teacherId (incomplete but valid)', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      courseId: 'course-1',
      semesterId: 'sem-1',
    });

    expect(teacherDirectory.isAssignable).not.toHaveBeenCalled();
    expect(result.group).toBe('A');
    expect(result.teacher).toBeNull();
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        after: expect.objectContaining({ group: 'A', teacherId: null }),
      }),
    );
  });

  it('rejects when permission is denied without opening a transaction', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseId: 'course-1',
        semesterId: 'sem-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(courseOfferingRepository.create).not.toHaveBeenCalled();
  });

  it('throws CourseNotFoundError when course does not exist', async () => {
    courseRepository.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseId: 'missing-course',
        semesterId: 'sem-1',
      }),
    ).rejects.toBeInstanceOf(CourseNotFoundError);
  });

  it('throws SemesterNotFoundError when semester does not exist', async () => {
    semesterReader.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseId: 'course-1',
        semesterId: 'missing-sem',
      }),
    ).rejects.toBeInstanceOf(SemesterNotFoundError);
  });

  it('throws TeacherNotAssignableError when teacherId is not an active TEACHER', async () => {
    teacherDirectory.isAssignable.mockResolvedValue(false);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseId: 'course-1',
        semesterId: 'sem-1',
        teacherId: 'inactive-user',
      }),
    ).rejects.toBeInstanceOf(TeacherNotAssignableError);

    expect(courseOfferingRepository.create).not.toHaveBeenCalled();
  });

  it('propagates CourseOfferingAlreadyExistsError on duplicate offering', async () => {
    courseOfferingRepository.create.mockRejectedValue(
      new CourseOfferingAlreadyExistsError('2026-II', 'A'),
    );

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseId: 'course-1',
        semesterId: 'sem-1',
      }),
    ).rejects.toBeInstanceOf(CourseOfferingAlreadyExistsError);

    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
