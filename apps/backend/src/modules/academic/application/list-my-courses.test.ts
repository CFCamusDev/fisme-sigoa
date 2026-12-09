import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import type {
  CourseOfferingRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { ListMyCoursesUseCase } from './list-my-courses.js';

describe('ListMyCoursesUseCase', () => {
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: ListMyCoursesUseCase;

  const OFFERING: CourseOfferingView = {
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
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    courseOfferingRepository.listMine.mockResolvedValue({
      items: [OFFERING],
      total: 1,
    });

    useCase = new ListMyCoursesUseCase({
      courseOfferingRepository,
      permissionChecker,
    });
  });

  it('lists the courses assigned to the actor', async () => {
    const result = await useCase.execute({
      actorId: 'teacher-1',
      page: 1,
      pageSize: 20,
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'academico.ver',
      scope: 'OWN',
    });
    expect(courseOfferingRepository.listMine).toHaveBeenCalledWith({
      teacherId: 'teacher-1',
      semesterId: undefined,
      page: 1,
      pageSize: 20,
    });
    expect(result).toEqual({
      items: [
        {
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
          updatedAt: '2026-08-01T10:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
  });

  it('does not return courses assigned to another teacher', async () => {
    courseOfferingRepository.listMine.mockImplementation(async (input) =>
      input.teacherId === 'teacher-1' ? { items: [OFFERING], total: 1 } : { items: [], total: 0 },
    );

    const otherResult = await useCase.execute({
      actorId: 'teacher-2',
      page: 1,
      pageSize: 20,
    });

    expect(courseOfferingRepository.listMine).toHaveBeenCalledWith({
      teacherId: 'teacher-2',
      semesterId: undefined,
      page: 1,
      pageSize: 20,
    });
    expect(otherResult).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  it('rejects when permission is denied without querying the repository', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(courseOfferingRepository.listMine).not.toHaveBeenCalled();
  });

  it('forwards optional semesterId filter', async () => {
    await useCase.execute({
      actorId: 'teacher-1',
      semesterId: 'sem-1',
      page: 2,
      pageSize: 10,
    });

    expect(courseOfferingRepository.listMine).toHaveBeenCalledWith({
      teacherId: 'teacher-1',
      semesterId: 'sem-1',
      page: 2,
      pageSize: 10,
    });
  });

  it('returns empty items and total 0 when the page is empty', async () => {
    courseOfferingRepository.listMine.mockResolvedValue({ items: [], total: 0 });

    const result = await useCase.execute({
      actorId: 'teacher-1',
      page: 3,
      pageSize: 20,
    });

    expect(result).toEqual({
      items: [],
      total: 0,
      page: 3,
      pageSize: 20,
    });
  });
});
