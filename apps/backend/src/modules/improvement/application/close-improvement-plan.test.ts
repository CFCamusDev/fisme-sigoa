import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ImprovementPlan } from '../domain/entities/improvement-plan.js';
import {
  ImprovementPlanNotClosableError,
  InvalidImprovementPlanTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { CloseImprovementPlanUseCase } from './close-improvement-plan.js';

function createSetup() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  const repository = mock<ImprovementPlanRepository>();
  const auditLogger = mock<AuditLogger>();
  auditLogger.log.mockResolvedValue(undefined);
  const unitOfWork: UnitOfWork = {
    run: async (fn) => fn(),
  };
  const now = new Date('2027-07-10T10:00:00.000Z');

  const useCase = new CloseImprovementPlanUseCase({
    permissionChecker,
    repository,
    unitOfWork,
    auditLogger,
    clock: () => now,
  });

  return { useCase, permissionChecker, repository, auditLogger, now };
}

function makePlanInFollowUp(actionIds: readonly string[] = ['a-1', 'a-2']) {
  return ImprovementPlan.restore({
    id: 'plan-1',
    programId: 'prog-1',
    year: 2027,
    status: 'IN_FOLLOW_UP',
    resolutionId: 'res-1',
    submittedAt: new Date('2027-03-01T10:00:00.000Z'),
    approvedAt: new Date('2027-03-05T10:00:00.000Z'),
    createdBy: 'user-1',
    createdAt: new Date('2027-02-20T10:00:00.000Z'),
    updatedAt: new Date('2027-04-01T10:00:00.000Z'),
    actionIds,
  });
}

describe('CloseImprovementPlanUseCase (HU-096, T-096-12)', () => {
  it('closes when every action is evaluated and audits the change', async () => {
    const { useCase, repository, auditLogger } = createSetup();
    repository.findByIdForUpdate.mockResolvedValue(makePlanInFollowUp());
    repository.listActionStatuses.mockResolvedValue(['EVALUATED', 'EVALUATED']);
    repository.closeFollowUp.mockResolvedValue(true);

    const result = await useCase.execute({ planId: 'plan-1', actorId: 'user-1', ip: '127.0.0.1' });

    expect(result.status).toBe('CLOSED');
    expect(repository.closeFollowUp).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'STATE_CHANGE',
        entity: 'ImprovementPlan',
        entityId: 'plan-1',
        actor: 'user-1',
        before: expect.objectContaining({ status: 'IN_FOLLOW_UP' }),
        after: expect.objectContaining({ status: 'CLOSED' }),
      }),
    );
  });

  it('rejects with the number of pending actions', async () => {
    const { useCase, repository, auditLogger } = createSetup();
    repository.findByIdForUpdate.mockResolvedValue(makePlanInFollowUp(['a-1', 'a-2', 'a-3']));
    repository.listActionStatuses.mockResolvedValue(['EVALUATED', 'IMPLEMENTED', 'IN_PROGRESS']);

    const error = await useCase
      .execute({ planId: 'plan-1', actorId: 'user-1' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ImprovementPlanNotClosableError);
    expect((error as Error).message).toContain('Faltan 2 acciones por evaluar');
    expect(repository.closeFollowUp).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects a plan without actions', async () => {
    const { useCase, repository } = createSetup();
    repository.findByIdForUpdate.mockResolvedValue(makePlanInFollowUp([]));
    repository.listActionStatuses.mockResolvedValue([]);

    await expect(useCase.execute({ planId: 'plan-1', actorId: 'user-1' })).rejects.toBeInstanceOf(
      ImprovementPlanNotClosableError,
    );
    expect(repository.closeFollowUp).not.toHaveBeenCalled();
  });

  it('rejects without permission', async () => {
    const { useCase, permissionChecker, repository } = createSetup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ planId: 'plan-1', actorId: 'user-2' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repository.findByIdForUpdate).not.toHaveBeenCalled();
  });

  it('reports a lost race as a transition error', async () => {
    const { useCase, repository, auditLogger } = createSetup();
    repository.findByIdForUpdate.mockResolvedValue(makePlanInFollowUp());
    repository.listActionStatuses.mockResolvedValue(['EVALUATED', 'EVALUATED']);
    repository.closeFollowUp.mockResolvedValue(false);

    await expect(useCase.execute({ planId: 'plan-1', actorId: 'user-1' })).rejects.toBeInstanceOf(
      InvalidImprovementPlanTransitionError,
    );
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
