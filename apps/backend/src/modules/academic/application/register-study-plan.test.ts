import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { StudyPlan } from '../domain/entities/study-plan.js';
import {
  StudyPlanAlreadyExistsError,
  StudyPlanProgramNotFoundError,
} from '../domain/errors/index.js';
import type {
  StudyPlanPermissionChecker,
  StudyPlanProgramResolver,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { RegisterStudyPlanUseCase } from './register-study-plan.js';

describe('RegisterStudyPlanUseCase', () => {
  let studyPlanRepository: MockProxy<StudyPlanRepository>;
  let programResolver: MockProxy<StudyPlanProgramResolver>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: RegisterStudyPlanUseCase;

  const FIXED_NOW = new Date('2026-05-10T10:00:00.000Z');

  beforeEach(() => {
    studyPlanRepository = mock<StudyPlanRepository>();
    programResolver = mock<StudyPlanProgramResolver>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    programResolver.getCurrentProgramId.mockResolvedValue('prog-1');
    studyPlanRepository.lockProgram.mockResolvedValue(undefined);
    studyPlanRepository.listByProgram.mockResolvedValue([]);
    auditLogger.log.mockResolvedValue(undefined);

    studyPlanRepository.create.mockImplementation(async (input) => ({
      id: input.id ?? 'sp-new',
      programId: input.programId,
      curriculumNumber: input.curriculumNumber,
      version: input.version,
      status: input.status,
      createdBy: input.actorId,
      createdAt: input.now,
      updatedAt: input.now,
    }));

    studyPlanRepository.setStatus.mockImplementation(async (input) => ({
      id: input.id,
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: input.status,
      createdBy: 'actor-0',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: input.now,
    }));

    useCase = new RegisterStudyPlanUseCase({
      studyPlanRepository,
      programResolver,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('registers the plan as current and audits it', async () => {
    const result = await useCase.execute({
      curriculumNumber: 4,
      version: 1,
      makeCurrent: true,
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(studyPlanRepository.lockProgram).toHaveBeenCalledWith('prog-1');
    expect(studyPlanRepository.setStatus).not.toHaveBeenCalled();
    expect(studyPlanRepository.create).toHaveBeenCalledWith({
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'StudyPlan',
      entityId: 'sp-new',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: null,
      after: {
        id: 'sp-new',
        programId: 'prog-1',
        curriculumNumber: 4,
        version: 1,
        status: 'CURRENT',
      },
    });
    expect(result).toEqual({
      id: 'sp-new',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdAt: FIXED_NOW.toISOString(),
      updatedAt: FIXED_NOW.toISOString(),
    });
  });

  it('demotes the previous current plan and audits both changes', async () => {
    const previousCurrent: StudyPlan = {
      id: 'sp-prev',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdBy: 'actor-0',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    studyPlanRepository.listByProgram.mockResolvedValue([previousCurrent]);

    const result = await useCase.execute({
      curriculumNumber: 5,
      version: 1,
      makeCurrent: true,
      actorId: 'actor-1',
    });

    expect(studyPlanRepository.setStatus).toHaveBeenCalledWith({
      id: 'sp-prev',
      status: 'HISTORICAL',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledTimes(2);
    expect(auditLogger.log).toHaveBeenNthCalledWith(1, {
      action: 'STATE_CHANGE',
      entity: 'StudyPlan',
      entityId: 'sp-prev',
      actor: 'actor-1',
      ip: undefined,
      before: { status: 'CURRENT' },
      after: { status: 'HISTORICAL' },
    });
    expect(auditLogger.log).toHaveBeenNthCalledWith(2, {
      action: 'CREATE',
      entity: 'StudyPlan',
      entityId: 'sp-new',
      actor: 'actor-1',
      ip: undefined,
      before: null,
      after: {
        id: 'sp-new',
        programId: 'prog-1',
        curriculumNumber: 5,
        version: 1,
        status: 'CURRENT',
      },
    });
    expect(result.status).toBe('CURRENT');
  });

  it('creates a historical plan when makeCurrent is false', async () => {
    const previousCurrent: StudyPlan = {
      id: 'sp-prev',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdBy: 'actor-0',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    studyPlanRepository.listByProgram.mockResolvedValue([previousCurrent]);

    const result = await useCase.execute({
      curriculumNumber: 5,
      version: 1,
      makeCurrent: false,
      actorId: 'actor-1',
    });

    expect(studyPlanRepository.setStatus).not.toHaveBeenCalled();
    expect(studyPlanRepository.create).toHaveBeenCalledWith({
      programId: 'prog-1',
      curriculumNumber: 5,
      version: 1,
      status: 'HISTORICAL',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('HISTORICAL');
  });

  it('throws forbidden without academico.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        curriculumNumber: 4,
        version: 1,
        makeCurrent: true,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('rejects a duplicated number and version', async () => {
    const existing: StudyPlan = {
      id: 'sp-1',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdBy: 'actor-0',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    studyPlanRepository.listByProgram.mockResolvedValue([existing]);

    await expect(
      useCase.execute({
        curriculumNumber: 4,
        version: 1,
        makeCurrent: true,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanAlreadyExistsError);

    expect(studyPlanRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('fails when there is no program', async () => {
    programResolver.getCurrentProgramId.mockResolvedValue(null);

    await expect(
      useCase.execute({
        curriculumNumber: 4,
        version: 1,
        makeCurrent: true,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanProgramNotFoundError);

    expect(studyPlanRepository.lockProgram).not.toHaveBeenCalled();
  });

  it('parses the response before committing', async () => {
    let settledInsideUow = false;
    studyPlanRepository.create.mockResolvedValue({
      id: '',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
      createdBy: 'actor-1',
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });
    unitOfWork.run.mockImplementation(async (work) => {
      const dto = await work();
      settledInsideUow = true;
      return dto;
    });

    await expect(
      useCase.execute({
        curriculumNumber: 4,
        version: 1,
        makeCurrent: true,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow();

    expect(settledInsideUow).toBe(false);
  });
});
