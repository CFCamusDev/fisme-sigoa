import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { ImprovementActionProps } from '../domain/entities/improvement-action.js';
import type { ImprovementPlanProps } from '../domain/entities/improvement-plan.js';
import { ImprovementPlanNotFoundError } from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { GetImprovementPlanUseCase } from './get-improvement-plan.js';

function action(id: string, status: ImprovementActionProps['status']): ImprovementActionProps {
  return {
    id,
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
    status,
    planId: 'plan-1',
    startedAt: new Date('2027-04-05T14:00:00.000Z'),
    createdBy: 'user-1',
    createdAt: new Date('2027-03-10T15:00:00.000Z'),
    updatedAt: new Date('2027-04-05T14:00:00.000Z'),
  };
}

function plan(status: ImprovementPlanProps['status']): ImprovementPlanProps {
  return {
    id: 'plan-1',
    programId: 'program-1',
    year: 2027,
    status,
    resolutionId: 'resolution-1',
    submittedAt: new Date('2027-03-20T10:00:00.000Z'),
    approvedAt: new Date('2027-03-25T10:00:00.000Z'),
    actionIds: ['a-1', 'a-2'],
    createdBy: 'user-1',
    createdAt: new Date('2027-03-15T10:00:00.000Z'),
    updatedAt: new Date('2027-03-25T10:00:00.000Z'),
  };
}

function setup(status: ImprovementPlanProps['status'], actions: ImprovementActionProps[]) {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementPlanRepository>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  repository.findDetailById.mockResolvedValue({ plan: plan(status), actions });
  return new GetImprovementPlanUseCase({ permissionChecker, repository });
}

describe('GetImprovementPlanUseCase canClose (HU-067, CA3)', () => {
  it('marks the plan as closable when all actions are evaluated', async () => {
    const useCase = setup('IN_FOLLOW_UP', [action('a-1', 'EVALUATED'), action('a-2', 'EVALUATED')]);

    const result = await useCase.execute({ planId: 'plan-1', actorId: 'user-1' });

    expect(result.canClose).toBe(true);
  });

  it('does not mark the plan as closable when an action is not evaluated yet', async () => {
    const useCase = setup('IN_FOLLOW_UP', [
      action('a-1', 'EVALUATED'),
      action('a-2', 'IMPLEMENTED'),
    ]);

    const result = await useCase.execute({ planId: 'plan-1', actorId: 'user-1' });

    expect(result.canClose).toBe(false);
  });

  it('does not mark an approved plan as closable', async () => {
    const useCase = setup('APPROVED', [action('a-1', 'EVALUATED')]);

    expect((await useCase.execute({ planId: 'plan-1', actorId: 'user-1' })).canClose).toBe(false);
  });

  it('fails when the plan does not exist', async () => {
    const permissionChecker = mock<ImprovementPermissionChecker>();
    const repository = mock<ImprovementPlanRepository>();
    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    repository.findDetailById.mockResolvedValue(null);

    await expect(
      new GetImprovementPlanUseCase({ permissionChecker, repository }).execute({
        planId: 'plan-1',
        actorId: 'user-1',
      }),
    ).rejects.toBeInstanceOf(ImprovementPlanNotFoundError);
  });
});
