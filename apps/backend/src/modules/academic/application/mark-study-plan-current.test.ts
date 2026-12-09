import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { StudyPlan } from '../domain/entities/study-plan.js';
import { StudyPlanNotFoundError } from '../domain/errors/index.js';
import type {
  StudyPlanPermissionChecker,
  StudyPlanProgramResolver,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { MarkStudyPlanCurrentUseCase } from './mark-study-plan-current.js';

describe('MarkStudyPlanCurrentUseCase', () => {
  let studyPlanRepository: MockProxy<StudyPlanRepository>;
  let programResolver: MockProxy<StudyPlanProgramResolver>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: MarkStudyPlanCurrentUseCase;

  const FIXED_NOW = new Date('2026-05-12T12:00:00.000Z');

  const currentPlan: StudyPlan = {
    id: 'sp-current',
    programId: 'prog-1',
    curriculumNumber: 4,
    version: 1,
    status: 'CURRENT',
    createdBy: 'actor-0',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const historicalPlan: StudyPlan = {
    id: 'sp-target',
    programId: 'prog-1',
    curriculumNumber: 5,
    version: 1,
    status: 'HISTORICAL',
    createdBy: 'actor-0',
    createdAt: new Date('2026-02-01T00:00:00.000Z'),
    updatedAt: new Date('2026-02-01T00:00:00.000Z'),
  };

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
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(historicalPlan);
    studyPlanRepository.listByProgram.mockResolvedValue([currentPlan, historicalPlan]);
    auditLogger.log.mockResolvedValue(undefined);

    studyPlanRepository.setStatus.mockImplementation(async (input) => {
      const base = input.id === currentPlan.id ? currentPlan : historicalPlan;
      return {
        ...base,
        status: input.status,
        updatedAt: input.now,
      };
    });

    useCase = new MarkStudyPlanCurrentUseCase({
      studyPlanRepository,
      programResolver,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('promotes the plan and demotes the previous one in one audited transaction', async () => {
    const result = await useCase.execute({
      studyPlanId: 'sp-target',
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(studyPlanRepository.lockProgram).toHaveBeenCalledWith('prog-1');
    expect(studyPlanRepository.findByIdForUpdate).toHaveBeenCalledWith('sp-target');
    expect(studyPlanRepository.setStatus).toHaveBeenNthCalledWith(1, {
      id: 'sp-current',
      status: 'HISTORICAL',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(studyPlanRepository.setStatus).toHaveBeenNthCalledWith(2, {
      id: 'sp-target',
      status: 'CURRENT',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledTimes(2);
    expect(auditLogger.log).toHaveBeenNthCalledWith(1, {
      action: 'STATE_CHANGE',
      entity: 'StudyPlan',
      entityId: 'sp-current',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: { status: 'CURRENT' },
      after: { status: 'HISTORICAL' },
    });
    expect(auditLogger.log).toHaveBeenNthCalledWith(2, {
      action: 'STATE_CHANGE',
      entity: 'StudyPlan',
      entityId: 'sp-target',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: { status: 'HISTORICAL' },
      after: { status: 'CURRENT' },
    });
    expect(result).toEqual({
      id: 'sp-target',
      curriculumNumber: 5,
      version: 1,
      status: 'CURRENT',
      createdAt: historicalPlan.createdAt.toISOString(),
      updatedAt: FIXED_NOW.toISOString(),
    });
  });

  it('does not write or audit when the plan is already current', async () => {
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(currentPlan);

    const result = await useCase.execute({
      studyPlanId: 'sp-current',
      actorId: 'actor-1',
    });

    expect(studyPlanRepository.setStatus).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(result.status).toBe('CURRENT');
    expect(result.id).toBe('sp-current');
  });

  it('returns 404 for an unknown plan', async () => {
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        studyPlanId: 'sp-missing',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotFoundError);

    studyPlanRepository.findByIdForUpdate.mockResolvedValue({
      ...historicalPlan,
      programId: 'other-program',
    });

    await expect(
      useCase.execute({
        studyPlanId: 'sp-target',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotFoundError);

    expect(studyPlanRepository.setStatus).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('throws forbidden without academico.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        studyPlanId: 'sp-target',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('rolls back when the audit fails', async () => {
    let uowCompleted = false;
    unitOfWork.run.mockImplementation(async (work) => {
      const value = await work();
      uowCompleted = true;
      return value;
    });
    auditLogger.log.mockRejectedValueOnce(new Error('audit write failure'));

    await expect(
      useCase.execute({
        studyPlanId: 'sp-target',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow('audit write failure');

    expect(uowCompleted).toBe(false);
  });
});
