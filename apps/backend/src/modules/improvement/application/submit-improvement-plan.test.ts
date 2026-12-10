import { mock } from 'vitest-mock-extended';
import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ImprovementPlan } from '../domain/entities/improvement-plan.js';
import {
  ImprovementPlanNotFoundError,
  ImprovementPlanResolutionNotEligibleError,
  InvalidImprovementPlanTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import type { ImprovementResolutionReader } from '../domain/ports/improvement-resolution-reader.js';
import { SubmitImprovementPlanForApprovalUseCase } from './submit-improvement-plan.js';

const CREATED_AT = new Date('2027-04-01T10:00:00.000Z');
const SUBMITTED_AT = new Date('2027-04-05T12:00:00.000Z');

function draftPlan() {
  return ImprovementPlan.create({
    id: 'plan-1',
    programId: 'program-1',
    year: 2027,
    actionIds: ['action-1', 'action-2'],
    createdBy: 'user-1',
    now: CREATED_AT,
  });
}

function setup() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const repository = mock<ImprovementPlanRepository>();
  const resolutionReader = mock<ImprovementResolutionReader>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  repository.findByIdForUpdate.mockResolvedValue(draftPlan());
  resolutionReader.findByIdForShare.mockResolvedValue({
    id: 'res-1',
    type: 'IMPROVEMENT_PLAN',
    status: 'REGISTERED',
    number: 'RD-PM-01/2027',
  });
  repository.submitForApproval.mockResolvedValue(true);

  const useCase = new SubmitImprovementPlanForApprovalUseCase({
    permissionChecker,
    repository,
    resolutionReader,
    unitOfWork,
    auditLogger,
    clock: () => SUBMITTED_AT,
  });

  return { permissionChecker, repository, resolutionReader, auditLogger, useCase };
}

describe('SubmitImprovementPlanForApprovalUseCase (HU-065, T-065-15)', () => {
  it('submits a draft plan for approval with an eligible resolution and audits before/after', async () => {
    const t = setup();

    const dto = await t.useCase.execute({
      planId: 'plan-1',
      resolutionId: 'res-1',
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
    expect(dto).toMatchObject({
      id: 'plan-1',
      status: 'PENDING_APPROVAL',
      resolutionId: 'res-1',
      submittedAt: SUBMITTED_AT.toISOString(),
      approvedAt: null,
    });
    expect(t.auditLogger.entries).toHaveLength(1);
    expect(t.auditLogger.entries[0]).toMatchObject({
      action: 'IMPROVEMENT_PLAN_SUBMITTED',
      entity: 'ImprovementPlan',
      entityId: 'plan-1',
      before: expect.objectContaining({ status: 'DRAFT', resolutionId: null }),
      after: dto,
    });
  });

  it('rejects execution when permission is denied', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('sin permiso'));

    await expect(
      t.useCase.execute({ planId: 'plan-1', resolutionId: 'res-1', actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.repository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(t.auditLogger.entries).toHaveLength(0);
  });

  it('throws NotFound when the plan does not exist', async () => {
    const t = setup();
    t.repository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      t.useCase.execute({ planId: 'missing', resolutionId: 'res-1', actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanNotFoundError);
  });

  it('rejects submitting a plan that is not in DRAFT', async () => {
    const t = setup();
    t.repository.findByIdForUpdate.mockResolvedValue(
      draftPlan().submitForApproval({ resolutionId: 'res-0', now: SUBMITTED_AT }),
    );

    await expect(
      t.useCase.execute({ planId: 'plan-1', resolutionId: 'res-1', actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(InvalidImprovementPlanTransitionError);
    expect(t.repository.submitForApproval).not.toHaveBeenCalled();
  });

  it.each([
    ['missing resolution', null],
    [
      'wrong resolution type',
      { id: 'res-1', type: 'EDUCATIONAL_OBJECTIVE', status: 'REGISTERED', number: 'RD-1' },
    ],
    [
      'already approved resolution',
      { id: 'res-1', type: 'IMPROVEMENT_PLAN', status: 'APPROVED', number: 'RD-1' },
    ],
  ] as const)('rejects %s', async (_label, resolution) => {
    const t = setup();
    t.resolutionReader.findByIdForShare.mockResolvedValue(resolution);

    await expect(
      t.useCase.execute({ planId: 'plan-1', resolutionId: 'res-1', actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanResolutionNotEligibleError);
    expect(t.repository.submitForApproval).not.toHaveBeenCalled();
  });

  it('propagates conflict when the resolution is already linked to another plan', async () => {
    const t = setup();
    t.repository.submitForApproval.mockRejectedValue(
      new ImprovementPlanResolutionNotEligibleError(
        'La resolución indicada ya está vinculada a otro plan de mejora.',
      ),
    );

    await expect(
      t.useCase.execute({ planId: 'plan-1', resolutionId: 'res-1', actorId: 'user-1' }),
    ).rejects.toBeInstanceOf(ImprovementPlanResolutionNotEligibleError);
    expect(t.auditLogger.entries).toHaveLength(0);
  });
});
