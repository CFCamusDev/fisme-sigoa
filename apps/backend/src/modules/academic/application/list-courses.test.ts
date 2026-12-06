import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { StudyPlan } from '../domain/entities/study-plan.js';
import { StudyPlanNotFoundError } from '../domain/errors/study-plan-not-found-error.js';
import type {
  CourseRepository,
  StudyPlanPermissionChecker,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { ListCoursesUseCase } from './list-courses.js';

describe('ListCoursesUseCase', () => {
  let studyPlanRepository: MockProxy<StudyPlanRepository>;
  let courseRepository: MockProxy<CourseRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: ListCoursesUseCase;

  const FIXED_NOW = new Date('2026-05-10T10:00:00.000Z');
  const STUDY_PLAN: StudyPlan = {
    id: 'sp-1',
    programId: 'prog-1',
    curriculumNumber: 4,
    version: 1,
    status: 'CURRENT',
    createdBy: 'actor-0',
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
  };

  beforeEach(() => {
    studyPlanRepository = mock<StudyPlanRepository>();
    courseRepository = mock<CourseRepository>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    studyPlanRepository.findById.mockResolvedValue(STUDY_PLAN);
    courseRepository.listPage.mockResolvedValue({ items: [], total: 0 });

    useCase = new ListCoursesUseCase({
      studyPlanRepository,
      courseRepository,
      permissionChecker,
    });
  });

  it('lists the courses of a plan', async () => {
    courseRepository.listPage.mockResolvedValue({
      items: [
        {
          id: 'course-1',
          studyPlanId: 'sp-1',
          cycle: 1,
          code: 'SI-101',
          name: 'Algoritmos',
          credits: 4,
          createdBy: 'actor-0',
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        },
      ],
      total: 1,
    });

    const result = await useCase.execute({
      studyPlanId: 'sp-1',
      page: 1,
      pageSize: 20,
      actorId: 'actor-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });
    expect(studyPlanRepository.findById).toHaveBeenCalledWith('sp-1');
    expect(result).toEqual({
      items: [
        {
          id: 'course-1',
          cycle: 1,
          code: 'SI-101',
          name: 'Algoritmos',
          credits: 4,
          createdAt: FIXED_NOW.toISOString(),
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
  });

  it('returns an empty page for a plan without courses', async () => {
    const result = await useCase.execute({
      studyPlanId: 'sp-1',
      page: 1,
      pageSize: 20,
      actorId: 'actor-1',
    });

    expect(result).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });
  });

  it('throws forbidden without academico.ver', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        page: 1,
        pageSize: 20,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(studyPlanRepository.findById).not.toHaveBeenCalled();
  });

  it('throws not found for an unknown plan', async () => {
    studyPlanRepository.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        studyPlanId: 'missing',
        page: 1,
        pageSize: 20,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotFoundError);

    expect(courseRepository.listPage).not.toHaveBeenCalled();
  });
});
