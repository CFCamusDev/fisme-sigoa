import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { AlignmentMatrix } from '../domain/entities/alignment-matrix.js';
import {
  MarkScaleInUseError,
  StudyPlanNotCurrentError,
} from '../domain/errors/alignment-errors.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { AlignmentMarkScale } from '../domain/value-objects/alignment-mark-scale.js';
import { UpdateAlignmentMarkScaleUseCase } from './update-alignment-mark-scale.js';

describe('UpdateAlignmentMarkScaleUseCase', () => {
  let matrixRepository: MockProxy<AlignmentMatrixRepository>;
  let markRepository: MockProxy<AlignmentMarkRepository>;
  let sourceReader: MockProxy<AlignmentSourceReader>;
  let permissionChecker: MockProxy<AlignmentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: UpdateAlignmentMarkScaleUseCase;

  const baseMatrix: AlignmentMatrix = {
    id: 'matrix-1',
    studyPlanId: 'plan-1',
    catalogVersionId: 'cat-1',
    markScale: AlignmentMarkScale.create(['I', 'R']),
    createdBy: 'actor-0',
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
    matrixRepository.findByIdForUpdate.mockResolvedValue(baseMatrix);
    sourceReader.findStudyPlan.mockResolvedValue({
      id: 'plan-1',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    sourceReader.findCatalogVersion.mockResolvedValue({ id: 'cat-1', number: 1 });
    sourceReader.listCourses.mockResolvedValue([]);
    sourceReader.listAttributes.mockResolvedValue([]);
    markRepository.listByMatrix.mockResolvedValue([]);
    matrixRepository.updateMarkScale.mockImplementation(async (input) => ({
      ...baseMatrix,
      markScale: input.markScale,
      updatedBy: input.actorId,
    }));

    useCase = new UpdateAlignmentMarkScaleUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('replaces the scale and audits before and after', async () => {
    const result = await useCase.execute({
      matrixId: 'matrix-1',
      markScale: ['I', 'R', 'D'],
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(result.changed).toBe(1);
    expect(result.view.matrix?.markScale).toEqual(['I', 'R', 'D']);
    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      entity: 'AlignmentMatrix',
      entityId: 'matrix-1',
      before: { markScale: ['I', 'R'] },
      after: { markScale: ['I', 'R', 'D'] },
    });
  });

  it('does nothing when the scale is the same', async () => {
    const result = await useCase.execute({
      matrixId: 'matrix-1',
      markScale: ['I', 'R'],
      actorId: 'actor-1',
    });

    expect(result.changed).toBe(0);
    expect(matrixRepository.updateMarkScale).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('refuses to drop a mark in use', async () => {
    markRepository.listByMatrix.mockResolvedValueOnce([
      {
        id: 'mark-1',
        matrixId: 'matrix-1',
        courseId: 'c1',
        attributeId: 'a1',
        mark: 'R',
        createdBy: 'actor-0',
        updatedBy: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    await expect(
      useCase.execute({
        matrixId: 'matrix-1',
        markScale: ['I'],
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(MarkScaleInUseError);
    expect(matrixRepository.updateMarkScale).not.toHaveBeenCalled();
  });

  it('rejects a historical plan', async () => {
    sourceReader.findStudyPlan.mockResolvedValueOnce({
      id: 'plan-1',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'HISTORICAL',
    });

    await expect(
      useCase.execute({
        matrixId: 'matrix-1',
        markScale: ['X'],
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotCurrentError);
  });

  it('denies without matriz.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError());

    await expect(
      useCase.execute({
        matrixId: 'matrix-1',
        markScale: ['X'],
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);
    expect(matrixRepository.findByIdForUpdate).not.toHaveBeenCalled();
  });
});
