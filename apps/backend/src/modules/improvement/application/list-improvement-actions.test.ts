import { mock } from 'vitest-mock-extended';
import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { ImprovementActionProps } from '../domain/entities/improvement-action.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { ListImprovementActionsUseCase } from './list-improvement-actions.js';

const row: ImprovementActionProps = {
  id: 'a1',
  programId: 'program-1',
  year: 2027,
  sequence: 1,
  code: 'AM-EPIS-01/2027',
  source: { type: 'MINUTES', minutesId: 'm1' },
  name: 'Acción',
  description: 'Descripción',
  attributeIds: ['ag-1'],
  objectiveIds: ['oe-1'],
  deadline: new Date('2027-06-30T00:00:00.000Z'),
  resources: 'Recursos',
  goals: 'Metas',
  responsibleMemberId: 'member-1',
  status: 'IDENTIFIED',
  planId: null,
  startedAt: null,
  createdBy: 'user-1',
  createdAt: new Date('2027-03-10T15:00:00.000Z'),
  updatedAt: new Date('2027-03-10T15:00:00.000Z'),
};

function setup() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementActionRepository>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  repository.list.mockResolvedValue({ items: [row], total: 41 });
  return {
    permissionChecker,
    repository,
    useCase: new ListImprovementActionsUseCase({ permissionChecker, repository }),
  };
}

describe('ListImprovementActionsUseCase (HU-064, T-064-09)', () => {
  it('returns DTOs with the page that was asked for', async () => {
    const t = setup();

    const result = await t.useCase.execute({ page: 2, pageSize: 20, actorId: 'user-1' });

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'accion_mejora.ver', scope: 'GLOBAL' }),
    );
    expect(result).toMatchObject({ total: 41, page: 2, pageSize: 20 });
    expect(result.items[0]).toMatchObject({
      code: 'AM-EPIS-01/2027',
      deadline: '2027-06-30',
      attributeResultId: null,
    });
  });

  it('does not read anything without the permission', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('sin permiso'));

    await expect(
      t.useCase.execute({ page: 1, pageSize: 20, actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.repository.list).not.toHaveBeenCalled();
  });

  it('lists only actions without a plan', async () => {
    const t = setup();

    await t.useCase.execute({
      page: 1,
      pageSize: 20,
      status: 'IDENTIFIED',
      withoutPlan: true,
      actorId: 'user-1',
    });

    expect(t.repository.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      status: 'IDENTIFIED',
      attributeResultId: undefined,
      withoutPlan: true,
    });
  });
});
