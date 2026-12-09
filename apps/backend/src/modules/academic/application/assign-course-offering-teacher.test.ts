import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import { CourseOfferingNotFoundError, TeacherNotAssignableError } from '../domain/errors/index.js';
import type {
  CourseOfferingRepository,
  StudyPlanPermissionChecker,
  TeacherDirectory,
} from '../domain/ports/index.js';
import { AssignCourseOfferingTeacherUseCase } from './assign-course-offering-teacher.js';

describe('AssignCourseOfferingTeacherUseCase', () => {
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let teacherDirectory: MockProxy<TeacherDirectory>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: AssignCourseOfferingTeacherUseCase;

  const FIXED_NOW = new Date('2026-08-05T14:00:00.000Z');
  const CURRENT_VIEW: CourseOfferingView = {
    id: 'off-1',
    course: {
      id: 'course-1',
      code: 'SI-301',
      name: 'Gobierno de TI',
      cycle: 6,
      credits: 4,
    },
    semester: { id: 'sem-1', code: '2026-II' },
    group: 'A',
    teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
    updatedAt: new Date('2026-08-01T10:00:00.000Z'),
  };

  beforeEach(() => {
    courseOfferingRepository = mock<CourseOfferingRepository>();
    teacherDirectory = mock<TeacherDirectory>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    courseOfferingRepository.findByIdForUpdate.mockResolvedValue(CURRENT_VIEW);
    teacherDirectory.isAssignable.mockResolvedValue(true);
    auditLogger.log.mockResolvedValue(undefined);
    courseOfferingRepository.assignTeacher.mockImplementation(async (input) => ({
      ...CURRENT_VIEW,
      teacher: { id: input.teacherId, fullName: 'Carlos Mendoza' },
      updatedAt: input.now,
    }));

    useCase = new AssignCourseOfferingTeacherUseCase({
      courseOfferingRepository,
      teacherDirectory,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('assigns the teacher and audits before and after', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      courseOfferingId: 'off-1',
      teacherId: 'teacher-2',
      ip: '127.0.0.1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(courseOfferingRepository.findByIdForUpdate).toHaveBeenCalledWith('off-1');
    expect(teacherDirectory.isAssignable).toHaveBeenCalledWith('teacher-2');
    expect(courseOfferingRepository.assignTeacher).toHaveBeenCalledWith({
      id: 'off-1',
      teacherId: 'teacher-2',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'UPDATE',
      entity: 'CourseOffering',
      entityId: 'off-1',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: { teacherId: 'teacher-1' },
      after: { teacherId: 'teacher-2' },
    });
    expect(result.teacher).toEqual({ id: 'teacher-2', fullName: 'Carlos Mendoza' });
    expect(result.updatedAt).toBe(FIXED_NOW.toISOString());
  });

  it('is idempotent when the assigned teacher does not change', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      courseOfferingId: 'off-1',
      teacherId: 'teacher-1',
    });

    expect(teacherDirectory.isAssignable).not.toHaveBeenCalled();
    expect(courseOfferingRepository.assignTeacher).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(result.teacher).toEqual({ id: 'teacher-1', fullName: 'Ana Torres' });
  });

  it('rejects when permission is denied without opening a transaction', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseOfferingId: 'off-1',
        teacherId: 'teacher-2',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('throws CourseOfferingNotFoundError when the offering does not exist', async () => {
    courseOfferingRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseOfferingId: 'missing-off',
        teacherId: 'teacher-2',
      }),
    ).rejects.toBeInstanceOf(CourseOfferingNotFoundError);
  });

  it('throws TeacherNotAssignableError when the target user is not an active TEACHER', async () => {
    teacherDirectory.isAssignable.mockResolvedValue(false);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        courseOfferingId: 'off-1',
        teacherId: 'invalid-user',
      }),
    ).rejects.toBeInstanceOf(TeacherNotAssignableError);

    expect(courseOfferingRepository.assignTeacher).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
