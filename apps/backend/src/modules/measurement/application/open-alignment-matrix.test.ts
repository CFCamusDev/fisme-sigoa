import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { AlignmentMatrix } from '../domain/entities/alignment-matrix.js';
import {
  CurrentCatalogVersionNotFoundError,
  StudyPlanNotCurrentError,
} from '../domain/errors/alignment-errors.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { AlignmentMarkScale } from '../domain/value-objects/alignment-mark-scale.js';
import { OpenAlignmentMatrixUseCase } from './open-alignment-matrix.js';

describe('OpenAlignmentMatrixUseCase', () => {
  let matrixRepository: MockProxy<AlignmentMatrixRepository>;
  let markRepository: MockProxy<AlignmentMarkRepository>;
  let sourceReader: MockProxy<AlignmentSourceReader>;
  let permissionChecker: MockProxy<AlignmentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: OpenAlignmentMatrixUseCase;

  const createdMatrix: AlignmentMatrix = {
    id: 'matrix-1',
    studyPlanId: 'plan-1',
    catalogVersionId: 'cat-1',
    markScale: AlignmentMarkScale.create(['X']),
    createdBy: 'actor-1',
    updatedBy: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    matrixRepository = mock<AlignmentMatrixRepository>();
    markRepository = mock<AlignmentMarkRepository>();
    sourceReader = mock<AlignmentSourceReader>();
    permissionChecker = mock<AlignmentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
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
    matrixRepository.createIfAbsent.mockResolvedValue({ matrix: createdMatrix, created: true });
    markRepository.listByMatrix.mockResolvedValue([]);

    useCase = new OpenAlignmentMatrixUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('creates the matrix with the default scale and audits CREATE', async () => {
    const result = await useCase.execute({
      studyPlanId: 'plan-1',
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(result.created).toBe(true);
    expect(result.view.matrix).toEqual({ id: 'matrix-1', markScale: ['X'] });
    expect(auditLogger.entries).toHaveLength(1);
    expect(auditLogger.entries[0]).toMatchObject({
      action: 'CREATE',
      entity: 'AlignmentMatrix',
      entityId: 'matrix-1',
      actor: 'actor-1',
      before: null,
      after: {
        studyPlanId: 'plan-1',
        catalogVersionId: 'cat-1',
        markScale: ['X'],
      },
    });
  });

  it('returns the existing matrix without auditing', async () => {
    matrixRepository.createIfAbsent.mockResolvedValueOnce({
      matrix: createdMatrix,
      created: false,
    });

    const result = await useCase.execute({
      studyPlanId: 'plan-1',
      markScale: ['I', 'R', 'D'],
      actorId: 'actor-2',
    });

    expect(result.created).toBe(false);
    expect(result.view.matrix?.markScale).toEqual(['X']);
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('rejects a historical plan and missing current catalog version', async () => {
    sourceReader.findStudyPlan.mockResolvedValueOnce({
      id: 'plan-1',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'HISTORICAL',
    });

    await expect(useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' })).rejects.toThrow(
      StudyPlanNotCurrentError,
    );

    sourceReader.findCurrentCatalogVersion.mockResolvedValueOnce(null);

    await expect(useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' })).rejects.toThrow(
      CurrentCatalogVersionNotFoundError,
    );
  });

  it('denies without matriz.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError());

    await expect(useCase.execute({ studyPlanId: 'plan-1', actorId: 'actor-1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(matrixRepository.createIfAbsent).not.toHaveBeenCalled();
  });
});
