import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import { CourseOfferingNotFoundError } from '../domain/errors/course-offering-not-found-error.js';
import type {
  CourseOfferingRepository,
  EnrollmentRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { ListEnrollmentsUseCase } from './list-enrollments.js';

describe('ListEnrollmentsUseCase', () => {
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let enrollmentRepository: MockProxy<EnrollmentRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: ListEnrollmentsUseCase;

  const OFFERING: CourseOfferingView = {
    id: 'off-1',
    course: { id: 'c-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
    semester: { id: 'sem-1', code: '2026-I' },
    group: 'A',
    teacher: { id: 'usr-1', fullName: 'Docente Prueba' },
    updatedAt: new Date('2026-06-01T10:00:00.000Z'),
  };

  beforeEach(() => {
    courseOfferingRepository = mock<CourseOfferingRepository>();
    enrollmentRepository = mock<EnrollmentRepository>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    courseOfferingRepository.findById.mockResolvedValue(OFFERING);
    enrollmentRepository.listByOffering.mockResolvedValue({ items: [], total: 0 });

    useCase = new ListEnrollmentsUseCase({
      courseOfferingRepository,
      enrollmentRepository,
      permissionChecker,
    });
  });

  it('rejects callers without academico.ver permission', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        page: 1,
        pageSize: 20,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(courseOfferingRepository.findById).not.toHaveBeenCalled();
  });

  it('throws CourseOfferingNotFoundError when offering does not exist', async () => {
    courseOfferingRepository.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-missing',
        page: 1,
        pageSize: 20,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(CourseOfferingNotFoundError);
  });

  it('returns an empty page with offering header when there are no enrollments', async () => {
    const result = await useCase.execute({
      courseOfferingId: 'off-1',
      page: 1,
      pageSize: 20,
      actorId: 'actor-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });
    expect(result).toEqual({
      offering: {
        id: 'off-1',
        course: { id: 'c-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
        semester: { id: 'sem-1', code: '2026-I' },
        group: 'A',
        teacher: { id: 'usr-1', fullName: 'Docente Prueba' },
        updatedAt: '2026-06-01T10:00:00.000Z',
      },
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  it('returns paginated enrollment DTOs without personal data', async () => {
    enrollmentRepository.listByOffering.mockResolvedValue({
      items: [
        {
          id: 'enr-1',
          courseOfferingId: 'off-1',
          student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
          status: 'DISABLED',
          suggestedNotEvaluatedReason: 'DISABLED',
          updatedAt: new Date('2026-06-02T12:00:00.000Z'),
        },
      ],
      total: 5,
    });

    const result = await useCase.execute({
      courseOfferingId: 'off-1',
      page: 2,
      pageSize: 1,
      actorId: 'actor-1',
    });

    expect(enrollmentRepository.listByOffering).toHaveBeenCalledWith({
      courseOfferingId: 'off-1',
      page: 2,
      pageSize: 1,
    });
    expect(result.total).toBe(5);
    expect(result.page).toBe(2);
    expect(result.pageSize).toBe(1);
    expect(result.items[0]).toEqual({
      id: 'enr-1',
      courseOfferingId: 'off-1',
      student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
      updatedAt: '2026-06-02T12:00:00.000Z',
    });
    expect(result.items[0]?.student).not.toHaveProperty('dni');
    expect(result.items[0]?.student).not.toHaveProperty('email');
  });
});
