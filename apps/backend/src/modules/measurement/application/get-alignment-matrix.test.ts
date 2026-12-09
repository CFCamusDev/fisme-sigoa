import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import {
  AlignmentStudyPlanNotFoundError,
  CurrentCatalogVersionNotFoundError,
} from '../domain/errors/alignment-errors.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { AlignmentMarkScale } from '../domain/value-objects/alignment-mark-scale.js';
import { GetAlignmentMatrixUseCase } from './get-alignment-matrix.js';

describe('GetAlignmentMatrixUseCase', () => {
  let matrixRepository: MockProxy<AlignmentMatrixRepository>;
  let markRepository: MockProxy<AlignmentMarkRepository>;
  let sourceReader: MockProxy<AlignmentSourceReader>;
  let permissionChecker: MockProxy<AlignmentPermissionChecker>;
  let useCase: GetAlignmentMatrixUseCase;

  beforeEach(() => {
    matrixRepository = mock<AlignmentMatrixRepository>();
    markRepository = mock<AlignmentMarkRepository>();
    sourceReader = mock<AlignmentSourceReader>();
    permissionChecker = mock<AlignmentPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    sourceReader.findStudyPlan.mockResolvedValue({
      id: 'plan-1',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    sourceReader.findCurrentCatalogVersion.mockResolvedValue({ id: 'cat-1', number: 1 });
    sourceReader.listCourses.mockResolvedValue([
      { id: 'course-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
    ]);
    sourceReader.listAttributes.mockResolvedValue([
      { id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
    ]);
    matrixRepository.findByPlanAndCatalog.mockResolvedValue(null);
    markRepository.listByMatrix.mockResolvedValue([]);

    useCase = new GetAlignmentMatrixUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker,
    });
  });

  it('returns the courses of the current plan and the attributes of the current catalog', async () => {
    const view = await useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' });

    expect(view.studyPlan).toEqual({
      id: 'plan-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    expect(view.courses).toHaveLength(1);
    expect(view.attributes).toHaveLength(1);
    expect(view.matrix).toBeNull();
    expect(view.marks).toEqual([]);
    expect(markRepository.listByMatrix).not.toHaveBeenCalled();
  });

  it('returns the stored marks when the matrix exists', async () => {
    matrixRepository.findByPlanAndCatalog.mockResolvedValueOnce({
      id: 'matrix-1',
      studyPlanId: 'plan-1',
      catalogVersionId: 'cat-1',
      markScale: AlignmentMarkScale.create(['X']),
      createdBy: 'actor-0',
      updatedBy: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    markRepository.listByMatrix.mockResolvedValueOnce([
      {
        id: 'mark-1',
        matrixId: 'matrix-1',
        courseId: 'course-1',
        attributeId: 'attr-1',
        mark: 'X',
        createdBy: 'actor-0',
        updatedBy: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    const view = await useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' });

    expect(view.matrix).toEqual({ id: 'matrix-1', markScale: ['X'] });
    expect(view.marks).toEqual([{ courseId: 'course-1', attributeId: 'attr-1', mark: 'X' }]);
  });

  it('denies without matriz.ver', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError());

    await expect(useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(sourceReader.findStudyPlan).not.toHaveBeenCalled();
  });

  it('rejects missing study plan or missing current catalog version', async () => {
    sourceReader.findStudyPlan.mockResolvedValueOnce(null);
    await expect(useCase.execute({ studyPlanId: 'missing', actorId: 'actor-1' })).rejects.toThrow(
      AlignmentStudyPlanNotFoundError,
    );

    sourceReader.findCurrentCatalogVersion.mockResolvedValueOnce(null);
    await expect(useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' })).rejects.toThrow(
      CurrentCatalogVersionNotFoundError,
    );
  });
});
