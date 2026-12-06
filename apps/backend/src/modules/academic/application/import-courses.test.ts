import { COURSE_IMPORT_MAX_FILE_BYTES } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { StudyPlan } from '../domain/entities/study-plan.js';
import {
  InvalidImportFileError,
  NothingToImportError,
  StudyPlanNotFoundError,
} from '../domain/errors/index.js';
import type {
  CourseImportFileReader,
  CourseRepository,
  StudyPlanPermissionChecker,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { ImportCoursesUseCase } from './import-courses.js';

describe('ImportCoursesUseCase', () => {
  let studyPlanRepository: MockProxy<StudyPlanRepository>;
  let courseRepository: MockProxy<CourseRepository>;
  let fileReader: MockProxy<CourseImportFileReader>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: ImportCoursesUseCase;

  const FIXED_NOW = new Date('2026-05-10T10:00:00.000Z');
  const VALID_BUFFER = Buffer.from('PK\x03\x04dummy-xlsx');
  const STUDY_PLAN: StudyPlan = {
    id: 'sp-1',
    programId: 'prog-1',
    curriculumNumber: 4,
    version: 1,
    status: 'CURRENT',
    createdBy: 'actor-0',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    studyPlanRepository = mock<StudyPlanRepository>();
    courseRepository = mock<CourseRepository>();
    fileReader = mock<CourseImportFileReader>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(STUDY_PLAN);
    courseRepository.listByPlan.mockResolvedValue([]);
    auditLogger.log.mockResolvedValue(undefined);

    fileReader.read.mockResolvedValue([
      { rowNumber: 2, cycle: '1', code: 'SI-101', name: 'Algoritmos', credits: '4' },
      { rowNumber: 3, cycle: '99', code: 'SI-102', name: 'Invalido', credits: '3' },
    ]);

    courseRepository.createMany.mockImplementation(async (inputs) =>
      inputs.map((input, index) => ({
        id: `course-${index + 1}`,
        studyPlanId: input.studyPlanId,
        cycle: input.cycle,
        code: input.code,
        name: input.name,
        credits: input.credits,
        createdBy: input.actorId,
        createdAt: input.now,
        updatedAt: input.now,
      })),
    );

    useCase = new ImportCoursesUseCase({
      studyPlanRepository,
      courseRepository,
      fileReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('previews valid rows and row errors without writing or auditing', async () => {
    const result = await useCase.execute({
      studyPlanId: 'sp-1',
      mode: 'preview',
      buffer: VALID_BUFFER,
      actorId: 'actor-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });
    expect(courseRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      mode: 'preview',
      validCount: 1,
      invalidCount: 1,
      importedCount: 0,
    });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]?.status).toBe('VALID');
    expect(result.rows[1]?.status).toBe('INVALID');
  });

  it('confirms only the valid rows and audits one summary', async () => {
    const result = await useCase.execute({
      studyPlanId: 'sp-1',
      mode: 'confirm',
      buffer: VALID_BUFFER,
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(courseRepository.createMany).toHaveBeenCalledTimes(1);
    expect(courseRepository.createMany).toHaveBeenCalledWith([
      {
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        actorId: 'actor-1',
        now: FIXED_NOW,
      },
    ]);
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'CourseImport',
      entityId: 'sp-1',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: null,
      after: {
        studyPlanId: 'sp-1',
        totalRows: 2,
        importedCount: 1,
        rejectedCount: 1,
        importedCodes: ['SI-101'],
      },
    });
    expect(result).toMatchObject({
      mode: 'confirm',
      validCount: 1,
      invalidCount: 1,
      importedCount: 1,
    });
  });

  it('throws NothingToImport when no row is valid', async () => {
    fileReader.read.mockResolvedValue([
      { rowNumber: 2, cycle: '99', code: 'SI-102', name: 'Invalido', credits: '3' },
    ]);

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        mode: 'confirm',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(NothingToImportError);

    expect(courseRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('throws forbidden without academico.importar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        mode: 'preview',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(fileReader.read).not.toHaveBeenCalled();
    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('fails when the plan does not exist', async () => {
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        studyPlanId: 'missing-plan',
        mode: 'confirm',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotFoundError);

    expect(courseRepository.createMany).not.toHaveBeenCalled();
  });

  it('rolls back when the audit fails', async () => {
    let settledInsideUow = false;
    auditLogger.log.mockRejectedValue(new Error('audit failure'));
    unitOfWork.run.mockImplementation(async (work) => {
      const dto = await work();
      settledInsideUow = true;
      return dto;
    });

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        mode: 'confirm',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow('audit failure');

    expect(settledInsideUow).toBe(false);
  });

  it('rejects an oversized or invalid file', async () => {
    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        mode: 'preview',
        buffer: Buffer.alloc(0),
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(InvalidImportFileError);

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        mode: 'preview',
        buffer: Buffer.alloc(COURSE_IMPORT_MAX_FILE_BYTES + 1, 0x50),
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(InvalidImportFileError);

    expect(fileReader.read).not.toHaveBeenCalled();
  });
});
