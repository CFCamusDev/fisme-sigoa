import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { StudyPlan } from '../domain/entities/study-plan.js';
import type {
  StudyPlanPermissionChecker,
  StudyPlanProgramResolver,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { ListStudyPlansUseCase } from './list-study-plans.js';

describe('ListStudyPlansUseCase', () => {
  let studyPlanRepository: MockProxy<StudyPlanRepository>;
  let programResolver: MockProxy<StudyPlanProgramResolver>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: ListStudyPlansUseCase;

  beforeEach(() => {
    studyPlanRepository = mock<StudyPlanRepository>();
    programResolver = mock<StudyPlanProgramResolver>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    programResolver.getCurrentProgramId.mockResolvedValue('prog-1');
    studyPlanRepository.listPage.mockResolvedValue({ items: [], total: 0 });

    useCase = new ListStudyPlansUseCase({
      studyPlanRepository,
      programResolver,
      permissionChecker,
    });
  });

  it('lists plans with the current one first', async () => {
    const current: StudyPlan = {
      id: 'sp-2',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdBy: 'actor-1',
      createdAt: new Date('2026-02-01T00:00:00.000Z'),
      updatedAt: new Date('2026-02-01T00:00:00.000Z'),
    };
    const historical: StudyPlan = {
      id: 'sp-1',
      programId: 'prog-1',
      curriculumNumber: 5,
      version: 1,
      status: 'HISTORICAL',
      createdBy: 'actor-1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    studyPlanRepository.listPage.mockResolvedValue({
      items: [current, historical],
      total: 2,
    });

    const result = await useCase.execute({
      actorId: 'actor-1',
      page: 1,
      pageSize: 10,
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });
    expect(studyPlanRepository.listPage).toHaveBeenCalledWith({
      programId: 'prog-1',
      page: 1,
      pageSize: 10,
    });
    expect(result.items.map((item) => item.id)).toEqual(['sp-2', 'sp-1']);
    expect(result.total).toBe(2);
  });

  it('returns an empty page without a program', async () => {
    programResolver.getCurrentProgramId.mockResolvedValue(null);

    const result = await useCase.execute({
      actorId: 'actor-1',
      page: 1,
      pageSize: 10,
    });

    expect(studyPlanRepository.listPage).not.toHaveBeenCalled();
    expect(result).toEqual({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
    });
  });

  it('throws forbidden without academico.ver', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        page: 1,
        pageSize: 10,
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(programResolver.getCurrentProgramId).not.toHaveBeenCalled();
  });
});
