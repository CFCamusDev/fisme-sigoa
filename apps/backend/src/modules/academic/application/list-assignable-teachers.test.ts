import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { StudyPlanPermissionChecker, TeacherDirectory } from '../domain/ports/index.js';
import { ListAssignableTeachersUseCase } from './list-assignable-teachers.js';

describe('ListAssignableTeachersUseCase', () => {
  let teacherDirectory: MockProxy<TeacherDirectory>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: ListAssignableTeachersUseCase;

  beforeEach(() => {
    teacherDirectory = mock<TeacherDirectory>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    teacherDirectory.listAssignable.mockResolvedValue({
      items: [{ id: 'teacher-1', fullName: 'Ana Torres' }],
      total: 1,
    });

    useCase = new ListAssignableTeachersUseCase({
      teacherDirectory,
      permissionChecker,
    });
  });

  it('lists only active teachers with id and full name', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      page: 1,
      pageSize: 20,
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(teacherDirectory.listAssignable).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });
    expect(result).toEqual({
      items: [{ id: 'teacher-1', fullName: 'Ana Torres' }],
      total: 1,
      page: 1,
      pageSize: 20,
    });
  });

  it('throws forbidden without academico.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(teacherDirectory.listAssignable).not.toHaveBeenCalled();
  });
});
