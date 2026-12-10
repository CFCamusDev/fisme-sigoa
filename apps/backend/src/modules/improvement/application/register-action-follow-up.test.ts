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
  ImprovementActionNotFoundError,
  ImprovementActionNotInProgressError,
  InvalidActionFollowUpError,
} from '../domain/errors/improvement-errors.js';
import type { ActionFollowUpRepository } from '../domain/ports/action-follow-up-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { RegisterActionFollowUpUseCase } from './register-action-follow-up.js';
import type { RegisterActionFollowUpCommand } from './register-action-follow-up.types.js';

const NOW = new Date('2027-04-20T16:00:00.000Z');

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
  status: 'IN_PROGRESS',
  planId: 'plan-1',
  startedAt: new Date('2027-04-05T14:00:00.000Z'),
  createdBy: 'user-1',
  createdAt: new Date('2027-03-10T15:00:00.000Z'),
  updatedAt: new Date('2027-04-05T14:00:00.000Z'),
};

function setup(overrides: Partial<ImprovementActionProps> = {}) {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementActionRepository>();
  const followUpRepository = mock<ActionFollowUpRepository>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
  repository.findByIdForShare.mockResolvedValue(
    ImprovementAction.restore({ ...actionProps, ...overrides }),
  );
  followUpRepository.create.mockResolvedValue(undefined);

  const useCase = new RegisterActionFollowUpUseCase({
    permissionChecker,
    repository,
    followUpRepository,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'follow-up-1',
    clock: () => NOW,
  });
  return { useCase, permissionChecker, repository, followUpRepository, auditLogger };
}

const command: RegisterActionFollowUpCommand = {
  actionId: 'action-1',
  progressPercent: 40,
  comment: '  Se actualizó el sílabo del curso. ',
  evidences: [{ url: 'https://example.com/silabo-2027', description: 'Sílabo actualizado' }],
  actorId: 'teacher-1',
  ip: '10.0.0.9',
};

describe('RegisterActionFollowUpUseCase (HU-066, T-066-14)', () => {
  it('registers a follow-up with evidence links and audits CREATE (CA2)', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result).toEqual({
      id: 'follow-up-1',
      actionId: 'action-1',
      progressPercent: 40,
      comment: 'Se actualizó el sílabo del curso.',
      evidences: [{ url: 'https://example.com/silabo-2027', description: 'Sílabo actualizado' }],
      createdBy: 'teacher-1',
      createdAt: NOW.toISOString(),
    });
    expect(t.followUpRepository.create).toHaveBeenCalledTimes(1);
    expect(t.auditLogger.events).toHaveLength(1);
    expect(t.auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'ActionFollowUp',
      entityId: 'follow-up-1',
      actor: 'teacher-1',
      ip: '10.0.0.9',
      before: null,
      after: { progressPercent: 40 },
    });
  });

  it('checks the avanzar permission on the action resource before reading it', async () => {
    const t = setup();

    await t.useCase.execute(command);

    expect(t.permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'accion_mejora.avanzar',
      resource: { type: 'IMPROVEMENT_ACTION', id: 'action-1' },
    });
  });

  it('rejects an action of another responsible and stores nothing', async () => {
    const t = setup();
    t.permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('sin permiso'),
    );

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.repository.findByIdForShare).not.toHaveBeenCalled();
    expect(t.followUpRepository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('fails when the action does not exist', async () => {
    const t = setup();
    t.repository.findByIdForShare.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ImprovementActionNotFoundError);
  });

  it.each(['IDENTIFIED', 'APPROVED'] as const)(
    'rejects a follow-up when the action is %s',
    async (status) => {
      const t = setup({ status, startedAt: null });

      await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
        ImprovementActionNotInProgressError,
      );
      expect(t.followUpRepository.create).not.toHaveBeenCalled();
      expect(t.auditLogger.events).toHaveLength(0);
    },
  );

  it.each([
    ['progress above 100', { progressPercent: 101 }],
    ['negative progress', { progressPercent: -5 }],
    ['fractional progress', { progressPercent: 10.5 }],
    ['a blank comment', { comment: '   ' }],
    ['no evidences', { evidences: [] }],
    [
      'more than five evidences',
      {
        evidences: Array.from({ length: 6 }, (_, index) => ({
          url: `https://example.com/${index}`,
          description: 'Evidencia',
        })),
      },
    ],
    ['an http link', { evidences: [{ url: 'http://example.com/a', description: 'Evidencia' }] }],
    [
      'a link that is not a url',
      { evidences: [{ url: 'no es un enlace', description: 'Evidencia' }] },
    ],
    [
      'a blank evidence description',
      { evidences: [{ url: 'https://example.com/a', description: ' ' }] },
    ],
  ])('stores nothing with %s', async (_label, overrides) => {
    const t = setup();

    await expect(t.useCase.execute({ ...command, ...overrides })).rejects.toBeInstanceOf(
      InvalidActionFollowUpError,
    );
    expect(t.followUpRepository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });
});
