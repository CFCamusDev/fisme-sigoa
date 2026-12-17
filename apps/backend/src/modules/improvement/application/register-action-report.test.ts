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
  ActionReportAlreadyRegisteredError,
  ImprovementActionNotFoundError,
  InvalidActionReportError,
  InvalidImprovementActionTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ActionReportRepository } from '../domain/ports/action-report-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { RegisterActionReportUseCase } from './register-action-report.js';
import type { RegisterActionReportCommand } from './register-action-report.types.js';

const NOW = new Date('2027-06-20T16:00:00.000Z');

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
  const reportRepository = mock<ActionReportRepository>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
  repository.findByIdForUpdate.mockResolvedValue(
    ImprovementAction.restore({ ...actionProps, ...overrides }),
  );
  repository.markImplemented.mockResolvedValue(true);
  reportRepository.create.mockResolvedValue(undefined);

  const useCase = new RegisterActionReportUseCase({
    permissionChecker,
    repository,
    reportRepository,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'report-1',
    clock: () => NOW,
  });
  return { useCase, permissionChecker, repository, reportRepository, auditLogger };
}

const command: RegisterActionReportCommand = {
  actionId: 'action-1',
  summary: '  Se actualizó el sílabo y se dictó el taller. ',
  results: 'Cobertura del 100 %',
  evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
  actorId: 'teacher-1',
  ip: '10.0.0.9',
};

describe('RegisterActionReportUseCase (HU-067, T-067-13)', () => {
  it('registers the report, implements the action and audits both changes (CA1)', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result.report).toEqual({
      id: 'report-1',
      actionId: 'action-1',
      summary: 'Se actualizó el sílabo y se dictó el taller.',
      results: 'Cobertura del 100 %',
      evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
      createdBy: 'teacher-1',
      createdAt: NOW.toISOString(),
    });
    expect(result.action).toMatchObject({ id: 'action-1', status: 'IMPLEMENTED' });
    expect(t.reportRepository.create).toHaveBeenCalledTimes(1);
    expect(t.repository.markImplemented).toHaveBeenCalledTimes(1);
    expect(t.auditLogger.events).toHaveLength(2);
    expect(t.auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'ActionReport',
      entityId: 'report-1',
      actor: 'teacher-1',
      ip: '10.0.0.9',
      before: null,
    });
    expect(t.auditLogger.events[1]).toMatchObject({
      action: 'STATE_CHANGE',
      entity: 'ImprovementAction',
      entityId: 'action-1',
      before: { status: 'IN_PROGRESS' },
      after: { status: 'IMPLEMENTED' },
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

    expect(t.repository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(t.reportRepository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('fails when the action does not exist', async () => {
    const t = setup();
    t.repository.findByIdForUpdate.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ImprovementActionNotFoundError);
  });

  it.each(['IMPLEMENTED', 'EVALUATED'] as const)(
    'rejects a second report when the action is %s',
    async (status) => {
      const t = setup({ status });

      await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
        ActionReportAlreadyRegisteredError,
      );
      expect(t.reportRepository.create).not.toHaveBeenCalled();
      expect(t.auditLogger.events).toHaveLength(0);
    },
  );

  it.each(['IDENTIFIED', 'APPROVED'] as const)(
    'rejects a report when the action is %s',
    async (status) => {
      const t = setup({ status, startedAt: null });

      await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
        InvalidImprovementActionTransitionError,
      );
      expect(t.reportRepository.create).not.toHaveBeenCalled();
      expect(t.auditLogger.events).toHaveLength(0);
    },
  );

  it('fails with a conflict and audits nothing when another execution changed the state', async () => {
    const t = setup();
    t.repository.markImplemented.mockResolvedValue(false);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(
      InvalidImprovementActionTransitionError,
    );
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it.each([
    ['a blank summary', { summary: '   ' }],
    ['blank results', { results: ' ' }],
    ['no evidences', { evidences: [] }],
    ['an http link', { evidences: [{ url: 'http://example.com/a', description: 'Evidencia' }] }],
    [
      'more than five evidences',
      {
        evidences: Array.from({ length: 6 }, (_, index) => ({
          url: `https://example.com/${index}`,
          description: 'Evidencia',
        })),
      },
    ],
  ])('stores nothing with %s', async (_label, overrides) => {
    const t = setup();

    await expect(t.useCase.execute({ ...command, ...overrides })).rejects.toBeInstanceOf(
      InvalidActionReportError,
    );
    expect(t.reportRepository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });
});
