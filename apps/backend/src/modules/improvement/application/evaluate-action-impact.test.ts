import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementAction,
  type ImprovementActionProps,
} from '../domain/entities/improvement-action.js';
import {
  ActionImpactAlreadyEvaluatedError,
  ImprovementActionNotFoundError,
  ImprovementActionNotImplementedError,
  InvalidActionImpactEvaluationError,
  InvalidImprovementActionTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ActionImpactEvaluationRepository } from '../domain/ports/action-impact-evaluation-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { EvaluateActionImpactUseCase } from './evaluate-action-impact.js';
import type { EvaluateActionImpactCommand } from './evaluate-action-impact.types.js';

const NOW = new Date('2027-07-05T16:00:00.000Z');

const actionProps: ImprovementActionProps = {
  id: 'action-1',
  programId: 'program-1',
  year: 2027,
  sequence: 1,
  code: 'AM-EPIS-01/2027',
  source: { type: 'MINUTES', minutesId: 'minutes-1' },
  name: 'Reforzar bases de datos',
  description: 'Actualizar el sílabo',
  attributeIds: ['ag-1'],
  objectiveIds: ['oe-1'],
  deadline: new Date('2027-06-30T00:00:00.000Z'),
  resources: 'Laboratorio',
  goals: 'Llegar al 70 %',
  responsibleMemberId: 'member-1',
  status: 'IMPLEMENTED',
  planId: 'plan-1',
  startedAt: new Date('2027-04-05T14:00:00.000Z'),
  createdBy: 'user-1',
  createdAt: new Date('2027-03-10T15:00:00.000Z'),
  updatedAt: new Date('2027-06-20T16:00:00.000Z'),
};

function setup(overrides: Partial<ImprovementActionProps> = {}) {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementActionRepository>();
  const evaluationRepository = mock<ActionImpactEvaluationRepository>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  repository.findByIdForUpdate.mockResolvedValue(
    ImprovementAction.restore({ ...actionProps, ...overrides }),
  );
  repository.markEvaluated.mockResolvedValue(true);
  evaluationRepository.create.mockResolvedValue(undefined);

  const useCase = new EvaluateActionImpactUseCase({
    permissionChecker,
    repository,
    evaluationRepository,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'evaluation-1',
    clock: () => NOW,
  });
  return { useCase, permissionChecker, repository, evaluationRepository, auditLogger };
}

const command: EvaluateActionImpactCommand = {
  actionId: 'action-1',
  assessment: '  El indicador del AG mejoró. ',
  actorId: 'committee-1',
  ip: '10.0.0.9',
};

describe('EvaluateActionImpactUseCase (HU-067, T-067-14)', () => {
  it('registers the evaluation, evaluates the action and audits both changes (CA2)', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result.evaluation).toEqual({
      id: 'evaluation-1',
      actionId: 'action-1',
      assessment: 'El indicador del AG mejoró.',
      createdBy: 'committee-1',
      createdAt: NOW.toISOString(),
    });
    expect(result.action).toMatchObject({ id: 'action-1', status: 'EVALUATED' });
    expect(t.auditLogger.events).toHaveLength(2);
    expect(t.auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'ActionImpactEvaluation',
      entityId: 'evaluation-1',
      before: null,
    });
    expect(t.auditLogger.events[1]).toMatchObject({
      action: 'STATE_CHANGE',
      entity: 'ImprovementAction',
      before: { status: 'IMPLEMENTED' },
      after: { status: 'EVALUATED' },
    });
  });

  it('requires the avanzar permission with global scope (the committee)', async () => {
    const t = setup();

    await t.useCase.execute(command);

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'committee-1',
      permission: 'accion_mejora.avanzar',
      scope: 'GLOBAL',
    });
  });

  it('rejects an actor without global scope and stores nothing', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('sin permiso'));

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.repository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(t.evaluationRepository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('fails when the action does not exist', async () => {
    const t = setup();
    t.repository.findByIdForUpdate.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ImprovementActionNotFoundError);
  });

  it('rejects a second evaluation', async () => {
    const t = setup({ status: 'EVALUATED' });

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
      ActionImpactAlreadyEvaluatedError,
    );
    expect(t.evaluationRepository.create).not.toHaveBeenCalled();
  });

  it.each(['IDENTIFIED', 'APPROVED', 'IN_PROGRESS'] as const)(
    'rejects an evaluation when the action is %s',
    async (status) => {
      const t = setup({ status });

      await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
        ImprovementActionNotImplementedError,
      );
      expect(t.evaluationRepository.create).not.toHaveBeenCalled();
      expect(t.auditLogger.events).toHaveLength(0);
    },
  );

  it('fails with a conflict and audits nothing when another execution changed the state', async () => {
    const t = setup();
    t.repository.markEvaluated.mockResolvedValue(false);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
      InvalidImprovementActionTransitionError,
    );
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('stores nothing with a blank assessment', async () => {
    const t = setup();

    await expect(t.useCase.execute({ ...command, assessment: '   ' })).rejects.toBeInstanceOf(
      InvalidActionImpactEvaluationError,
    );
    expect(t.evaluationRepository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });
});
