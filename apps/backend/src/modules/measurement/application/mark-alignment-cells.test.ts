import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { AlignmentMark } from '../domain/entities/alignment-mark.js';
import type { AlignmentMatrix } from '../domain/entities/alignment-matrix.js';
import {
  AlignmentMatrixNotFoundError,
  StudyPlanNotCurrentError,
} from '../domain/errors/alignment-errors.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { AlignmentMarkScale } from '../domain/value-objects/alignment-mark-scale.js';
import { MarkAlignmentCellsUseCase } from './mark-alignment-cells.js';

describe('MarkAlignmentCellsUseCase', () => {
  let matrixRepository: MockProxy<AlignmentMatrixRepository>;
  let markRepository: MockProxy<AlignmentMarkRepository>;
  let sourceReader: MockProxy<AlignmentSourceReader>;
  let permissionChecker: MockProxy<AlignmentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: MarkAlignmentCellsUseCase;

  const baseMatrix: AlignmentMatrix = {
    id: 'matrix-1',
    studyPlanId: 'plan-1',
    catalogVersionId: 'cat-1',
    markScale: AlignmentMarkScale.create(['I', 'R', 'D']),
    createdBy: 'actor-0',
    updatedBy: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const existingMarks: AlignmentMark[] = [
    {
      id: 'mark-1',
      matrixId: 'matrix-1',
      courseId: 'course-1',
      attributeId: 'attr-1',
      mark: 'I',
      createdBy: 'actor-0',
      updatedBy: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
    {
      id: 'mark-2',
      matrixId: 'matrix-1',
      courseId: 'course-1',
      attributeId: 'attr-2',
      mark: 'D',
      createdBy: 'actor-0',
      updatedBy: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  ];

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
    sourceReader.listCourses.mockResolvedValue([
      { id: 'course-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
    ]);
    sourceReader.listAttributes.mockResolvedValue([
      { id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
      { id: 'attr-2', code: 'AG-C02', name: 'Atributo 2', order: 2 },
    ]);
    markRepository.listByMatrix.mockResolvedValue(existingMarks);
    markRepository.applyChanges.mockResolvedValue(undefined);

    useCase = new MarkAlignmentCellsUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('sets, replaces and clears marks and audits before and after', async () => {
    markRepository.listByMatrix.mockResolvedValueOnce(existingMarks).mockResolvedValueOnce([
      {
        ...existingMarks[0]!,
        mark: 'R',
        updatedBy: 'actor-1',
      },
    ]);

    const result = await useCase.execute({
      matrixId: 'matrix-1',
      changes: [
        { courseId: 'course-1', attributeId: 'attr-1', mark: 'R' },
        { courseId: 'course-1', attributeId: 'attr-2', mark: null },
      ],
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(result.changed).toBe(2);
    expect(result.view.marks).toEqual([{ courseId: 'course-1', attributeId: 'attr-1', mark: 'R' }]);
    expect(markRepository.applyChanges).toHaveBeenCalledTimes(1);
    expect(auditLogger.entries).toHaveLength(1);
    expect(auditLogger.entries[0]).toMatchObject({
      action: 'UPDATE',
      entity: 'AlignmentMatrix',
      entityId: 'matrix-1',
      actor: 'actor-1',
      before: {
        changes: [
          { courseId: 'course-1', attributeId: 'attr-1', mark: 'I' },
          { courseId: 'course-1', attributeId: 'attr-2', mark: 'D' },
        ],
      },
      after: {
        changes: [
          { courseId: 'course-1', attributeId: 'attr-1', mark: 'R' },
          { courseId: 'course-1', attributeId: 'attr-2', mark: null },
        ],
      },
    });
  });

  it('skips persistence and audit when changes have no effect', async () => {
    const result = await useCase.execute({
      matrixId: 'matrix-1',
      changes: [{ courseId: 'course-1', attributeId: 'attr-1', mark: 'I' }],
      actorId: 'actor-1',
    });

    expect(result.changed).toBe(0);
    expect(markRepository.applyChanges).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('denies without matriz.editar and does not touch repositories', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError());

    await expect(
      useCase.execute({
        matrixId: 'matrix-1',
        changes: [{ courseId: 'course-1', attributeId: 'attr-1', mark: 'R' }],
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(matrixRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(markRepository.applyChanges).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('rejects a historical study plan and a missing matrix', async () => {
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
        changes: [{ courseId: 'course-1', attributeId: 'attr-1', mark: 'R' }],
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotCurrentError);

    matrixRepository.findByIdForUpdate.mockResolvedValueOnce(null);

    await expect(
      useCase.execute({
        matrixId: 'missing',
        changes: [{ courseId: 'course-1', attributeId: 'attr-1', mark: 'R' }],
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(AlignmentMatrixNotFoundError);
  });
});
