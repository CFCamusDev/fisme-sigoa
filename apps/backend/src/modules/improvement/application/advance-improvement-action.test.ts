import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementAction,
  type ImprovementActionProps,
} from '../domain/entities/improvement-action.js';
import { ImprovementPlan } from '../domain/entities/improvement-plan.js';
import {
  ImprovementActionAlreadyStartedError,
  ImprovementActionNotFoundError,
  InvalidImprovementActionTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { AdvanceImprovementActionUseCase } from './advance-improvement-action.js';
import type { AdvanceImprovementActionCommand } from './advance-improvement-action.types.js';

const NOW = new Date('2027-04-05T14:00:00.000Z');

const baseProps: ImprovementActionProps = {
  id: 'action-1',
  programId: 'program-1',
  year: 2027,
  sequence: 1,
  code: 'AM-EPIS-01/2027',
  source: { type: 'ATTRIBUTE_RESULT', attributeResultId: 'result-1' },
  name: 'Reforzar bases de datos',
  description: 'Actualizar el sílabo',
  attributeIds: ['ag-1'],
  objectiveIds: ['oe-1'],
  deadline: new Date('2027-06-30T00:00:00.000Z'),
  resources: 'Laboratorio',
  goals: 'Llegar al 70 %',
  responsibleMemberId: 'member-1',
  status: 'APPROVED',
  planId: 'plan-1',
  startedAt: null,
  createdBy: 'user-1',
  createdAt: new Date('2027-03-10T15:00:00.000Z'),
  updatedAt: new Date('2027-03-10T15:00:00.000Z'),
};

function plan(status: 'APPROVED' | 'IN_FOLLOW_UP'): ImprovementPlan {
  return ImprovementPlan.restore({
    id: 'plan-1',
    programId: 'program-1',
    year: 2027,
    status,
    resolutionId: 'resolution-1',
    submittedAt: new Date('2027-03-20T10:00:00.000Z'),
    approvedAt: new Date('2027-03-25T10:00:00.000Z'),
    createdBy: 'user-1',
    createdAt: new Date('2027-03-15T10:00:00.000Z'),
    updatedAt: new Date('2027-03-25T10:00:00.000Z'),
    actionIds: ['action-1'],
  });
}

function setup(overrides: Partial<ImprovementActionProps> = {}) {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementActionRepository>();
  const planRepository = mock<ImprovementPlanRepository>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
  repository.findByIdForUpdate.mockResolvedValue(
    ImprovementAction.restore({ ...baseProps, ...overrides }),
  );
  repository.markStarted.mockResolvedValue(true);
  planRepository.findByIdForUpdate.mockResolvedValue(plan('APPROVED'));
  planRepository.markFollowUpStarted.mockResolvedValue(true);

  const useCase = new AdvanceImprovementActionUseCase({
    permissionChecker,
    repository,
    planRepository,
    unitOfWork,
    auditLogger,
    clock: () => NOW,
  });
  return { useCase, permissionChecker, repository, planRepository, auditLogger };
}

const command: AdvanceImprovementActionCommand = {
  actionId: 'action-1',
  actorId: 'teacher-1',
  ip: '10.0.0.9',
  meta: { method: 'POST', route: '/improvement-actions/:id/advance' },
};

describe('AdvanceImprovementActionUseCase (HU-066, T-066-13)', () => {
  it('starts the action and records startedAt (CA1)', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result).toMatchObject({
      id: 'action-1',
      status: 'IN_PROGRESS',
      startedAt: NOW.toISOString(),
    });
    expect(t.repository.markStarted).toHaveBeenCalledTimes(1);
    const stateChange = t.auditLogger.events.find((event) => event.entity === 'ImprovementAction');
    expect(stateChange).toMatchObject({
      action: 'STATE_CHANGE',
      entityId: 'action-1',
      actor: 'teacher-1',
      ip: '10.0.0.9',
      before: { status: 'APPROVED', startedAt: null },
      after: { status: 'IN_PROGRESS', startedAt: NOW.toISOString() },
    });
  });

  it('checks the avanzar permission on the action resource before reading it', async () => {
    const t = setup();

    await t.useCase.execute(command);

    expect(t.permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'accion_mejora.avanzar',
      resource: { type: 'IMPROVEMENT_ACTION', id: 'action-1' },
      meta: command.meta,
    });
  });

  it('rejects an action of another responsible and changes nothing (CA3)', async () => {
    const t = setup();
    t.permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('sin permiso'),
    );

    await expect(t.useCase.execute({ ...command, actorId: 'teacher-2' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    expect(t.repository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(t.repository.markStarted).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('fails when the action does not exist', async () => {
    const t = setup();
    t.repository.findByIdForUpdate.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ImprovementActionNotFoundError);
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('rejects an action that is not approved and audits nothing', async () => {
    const t = setup({ status: 'IDENTIFIED', planId: null });

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
      InvalidImprovementActionTransitionError,
    );
    expect(t.repository.markStarted).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('rejects an action that was already started with a conflict', async () => {
    const t = setup({ status: 'IN_PROGRESS', startedAt: new Date('2027-04-01T10:00:00.000Z') });

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
      ImprovementActionAlreadyStartedError,
    );
    expect(t.repository.markStarted).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('fails without auditing when a concurrent execution changed the state first', async () => {
    const t = setup();
    t.repository.markStarted.mockResolvedValue(false);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
      InvalidImprovementActionTransitionError,
    );
    expect(t.auditLogger.events).toHaveLength(0);
    expect(t.planRepository.markFollowUpStarted).not.toHaveBeenCalled();
  });

  it('moves the approved plan to in follow-up once and audits it', async () => {
    const t = setup();

    await t.useCase.execute(command);

    expect(t.planRepository.markFollowUpStarted).toHaveBeenCalledTimes(1);
    const planEvent = t.auditLogger.events.find((event) => event.entity === 'ImprovementPlan');
    expect(planEvent).toMatchObject({
      action: 'STATE_CHANGE',
      entityId: 'plan-1',
      before: { status: 'APPROVED' },
      after: { status: 'IN_FOLLOW_UP' },
    });
    expect(t.auditLogger.events).toHaveLength(2);
  });

  it('leaves the plan alone when it is already in follow-up', async () => {
    const t = setup();
    t.planRepository.findByIdForUpdate.mockResolvedValue(plan('IN_FOLLOW_UP'));

    await t.useCase.execute(command);

    expect(t.planRepository.markFollowUpStarted).not.toHaveBeenCalled();
    expect(t.auditLogger.events.map((event) => event.entity)).toEqual(['ImprovementAction']);
  });

  it('does not audit the plan when another execution already moved it', async () => {
    const t = setup();
    t.planRepository.markFollowUpStarted.mockResolvedValue(false);

    await t.useCase.execute(command);

    expect(t.auditLogger.events.map((event) => event.entity)).toEqual(['ImprovementAction']);
  });

  it('does not touch plans for an action without plan', async () => {
    const t = setup({ planId: null });

    await t.useCase.execute(command);

    expect(t.planRepository.findByIdForUpdate).not.toHaveBeenCalled();
  });
});
