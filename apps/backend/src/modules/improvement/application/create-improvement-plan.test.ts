import { mock } from 'vitest-mock-extended';
import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementPlanActionsUnavailableError,
  ImprovementPlanAlreadyExistsError,
  InvalidImprovementPlanError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { CreateImprovementPlanUseCase } from './create-improvement-plan.js';

const NOW = new Date('2027-04-01T10:00:00.000Z');

function setup() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementPlanRepository>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  repository.findActionCandidates.mockResolvedValue([
    { id: 'action-1', programId: 'program-1', status: 'IDENTIFIED', planId: null },
    { id: 'action-2', programId: 'program-1', status: 'IDENTIFIED', planId: null },
  ]);
  repository.createAndLinkActions.mockResolvedValue(undefined);

  const useCase = new CreateImprovementPlanUseCase({
    permissionChecker,
    repository,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'plan-1',
    clock: () => NOW,
  });

  return { permissionChecker, repository, auditLogger, useCase };
}

describe('CreateImprovementPlanUseCase (HU-065, T-065-14)', () => {
  it('creates a draft plan and links the identified actions', async () => {
    const t = setup();

    const dto = await t.useCase.execute({
      year: 2027,
      actionIds: ['action-1', 'action-2'],
      actorId: 'user-1',
      ip: '127.0.0.1',
    });

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-1',
        permission: 'plan_mejora.editar',
        scope: 'GLOBAL',
      }),
    );
    expect(t.repository.createAndLinkActions).toHaveBeenCalledTimes(1);
    expect(dto).toEqual({
      id: 'plan-1',
      programId: 'program-1',
      year: 2027,
      status: 'DRAFT',
      resolutionId: null,
      submittedAt: null,
      approvedAt: null,
      actionCount: 2,
      createdAt: NOW.toISOString(),
    });
    expect(t.auditLogger.entries).toHaveLength(1);
    expect(t.auditLogger.entries[0]).toMatchObject({
      action: 'IMPROVEMENT_PLAN_CREATED',
      entity: 'ImprovementPlan',
      entityId: 'plan-1',
      before: null,
      after: dto,
    });
  });

  it('rejects execution when permission is denied', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('sin permiso'));

    await expect(
      t.useCase.execute({ year: 2027, actionIds: ['action-1'], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.repository.findActionCandidates).not.toHaveBeenCalled();
    expect(t.auditLogger.entries).toHaveLength(0);
  });

  it('rejects empty or repeated action lists', async () => {
    const t = setup();

    await expect(
      t.useCase.execute({ year: 2027, actionIds: [], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(InvalidImprovementPlanError);
    await expect(
      t.useCase.execute({ year: 2027, actionIds: ['action-1', 'action-1'], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(InvalidImprovementPlanError);
  });

  it('rejects when actions do not exist, are already linked or not identified', async () => {
    const t = setup();
    t.repository.findActionCandidates.mockResolvedValueOnce([
      { id: 'action-1', programId: 'program-1', status: 'IDENTIFIED', planId: null },
    ]);

    await expect(
      t.useCase.execute({ year: 2027, actionIds: ['action-1', 'action-2'], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanActionsUnavailableError);

    t.repository.findActionCandidates.mockResolvedValueOnce([
      { id: 'action-1', programId: 'program-1', status: 'IDENTIFIED', planId: 'other-plan' },
      { id: 'action-2', programId: 'program-1', status: 'IDENTIFIED', planId: null },
    ]);

    await expect(
      t.useCase.execute({ year: 2027, actionIds: ['action-1', 'action-2'], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanActionsUnavailableError);
  });

  it('rejects actions from different programs', async () => {
    const t = setup();
    t.repository.findActionCandidates.mockResolvedValueOnce([
      { id: 'action-1', programId: 'program-1', status: 'IDENTIFIED', planId: null },
      { id: 'action-2', programId: 'program-2', status: 'IDENTIFIED', planId: null },
    ]);

    await expect(
      t.useCase.execute({ year: 2027, actionIds: ['action-1', 'action-2'], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanActionsUnavailableError);
    expect(t.repository.createAndLinkActions).not.toHaveBeenCalled();
  });

  it('propagates duplicate year conflict without auditing', async () => {
    const t = setup();
    t.repository.createAndLinkActions.mockRejectedValueOnce(
      new ImprovementPlanAlreadyExistsError(2027),
    );

    await expect(
      t.useCase.execute({ year: 2027, actionIds: ['action-1', 'action-2'], actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanAlreadyExistsError);
    expect(t.auditLogger.entries).toHaveLength(0);
  });
});
