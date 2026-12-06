import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import { SemesterNotFoundError } from '../domain/errors/semester-not-found-error.js';
import type {
  CourseOfferingRepository,
  SemesterReader,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { ListCourseOfferingsUseCase } from './list-course-offerings.js';

describe('ListCourseOfferingsUseCase', () => {
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let semesterReader: MockProxy<SemesterReader>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: ListCourseOfferingsUseCase;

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
    semesterReader = mock<SemesterReader>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    semesterReader.findById.mockResolvedValue({ id: 'sem-1', code: '2026-II' });
    courseOfferingRepository.listBySemester.mockResolvedValue({
      items: [OFFERING],
      total: 1,
    });

    useCase = new ListCourseOfferingsUseCase({
      courseOfferingRepository,
      semesterReader,
      permissionChecker,
    });
  });

  it('lists the offerings of the semester', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      semesterId: 'sem-1',
      page: 1,
      pageSize: 20,
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });
    expect(courseOfferingRepository.listBySemester).toHaveBeenCalledWith({
      semesterId: 'sem-1',
      page: 1,
      pageSize: 20,
    });
    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.course.code).toBe('SI-301');
  });

  it('returns an empty page for a semester without offerings', async () => {
    courseOfferingRepository.listBySemester.mockResolvedValue({ items: [], total: 0 });

    const result = await useCase.execute({
      actorId: 'actor-1',
      semesterId: 'sem-1',
      page: 1,
      pageSize: 20,
    });

    expect(result).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  it('throws forbidden without academico.ver', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        semesterId: 'sem-1',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(semesterReader.findById).not.toHaveBeenCalled();
  });

  it('throws not found for an unknown semester', async () => {
    semesterReader.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        semesterId: 'missing-sem',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toBeInstanceOf(SemesterNotFoundError);

    expect(courseOfferingRepository.listBySemester).not.toHaveBeenCalled();
  });
});
