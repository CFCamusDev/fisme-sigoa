import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { PlanAssessment } from '../domain/entities/plan-assessment.js';
import {
  PlanAssessmentExecutionFrozenError,
  PlanAssessmentExecutionTypeError,
} from '../domain/errors/plan-assessment-errors.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import { OpenPlanAssessmentUseCase } from './open-plan-assessment.js';

describe('OpenPlanAssessmentUseCase', () => {
  let planRepository: MockProxy<PlanAssessmentRepository>;
  let itemRepository: MockProxy<PlanAssessmentItemRepository>;
  let sourceReader: MockProxy<PlanAssessmentSourceReader>;
  let defaultsReader: MockProxy<PlanAssessmentDefaultsReader>;
  let permissionChecker: MockProxy<PlanAssessmentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: OpenPlanAssessmentUseCase;

  const NOW = new Date('2026-06-01T12:00:00Z');

  const baseExecution = {
    id: 'exec-1',
    programId: 'prog-1',
    type: 'P622',
    name: 'Medición directa 2026-II',
    status: 'IN_PROGRESS',
    semester: { id: 'sem-1', code: '2026-II' },
    catalogVersion: { id: 'cat-1', number: 1 },
  };

  const createdPlan: PlanAssessment = {
    id: 'plan-1',
    executionId: 'exec-1',
    semesterId: 'sem-1',
    catalogVersionId: 'cat-1',
    status: 'DRAFT',
    approvedBy: null,
    approvedAt: null,
    createdBy: 'actor-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  beforeEach(() => {
    planRepository = mock<PlanAssessmentRepository>();
    itemRepository = mock<PlanAssessmentItemRepository>();
    sourceReader = mock<PlanAssessmentSourceReader>();
    defaultsReader = mock<PlanAssessmentDefaultsReader>();
    permissionChecker = mock<PlanAssessmentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    sourceReader.findExecution.mockResolvedValue(baseExecution);
    sourceReader.listAttributes.mockResolvedValue([]);
    sourceReader.listAlignedCourses.mockResolvedValue([]);
    defaultsReader.resolve.mockResolvedValue({ directWeight: 70, indirectWeight: 30, target: 70 });
    itemRepository.listByPlan.mockResolvedValue([]);
    planRepository.createIfAbsent.mockResolvedValue({ plan: createdPlan, created: true });

    useCase = new OpenPlanAssessmentUseCase({
      planRepository,
      itemRepository,
      sourceReader,
      defaultsReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('creates the draft plan copying semester and catalog and audits CREATE', async () => {
    const result = await useCase.execute({
      actorId: 'actor-1',
      executionId: 'exec-1',
    });

    expect(result.created).toBe(true);
    expect(result.view.plan?.id).toBe('plan-1');
    expect(result.view.plan?.status).toBe('DRAFT');
    expect(planRepository.createIfAbsent).toHaveBeenCalledWith({
      executionId: 'exec-1',
      semesterId: 'sem-1',
      catalogVersionId: 'cat-1',
      createdBy: 'actor-1',
    });
    expect(auditLogger.entries).toHaveLength(1);
    expect(auditLogger.entries[0]?.action).toBe('CREATE');
    expect(auditLogger.entries[0]?.entity).toBe('PlanAssessment');
  });

  it('returns the existing plan without auditing', async () => {
    planRepository.createIfAbsent.mockResolvedValue({ plan: createdPlan, created: false });

    const result = await useCase.execute({
      actorId: 'actor-1',
      executionId: 'exec-1',
    });

    expect(result.created).toBe(false);
    expect(result.view.plan?.id).toBe('plan-1');
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('rejects an execution that is not P622', async () => {
    sourceReader.findExecution.mockResolvedValue({
      ...baseExecution,
      type: 'P612',
    });

    await expect(useCase.execute({ actorId: 'actor-1', executionId: 'exec-1' })).rejects.toThrow(
      PlanAssessmentExecutionTypeError,
    );

    expect(planRepository.createIfAbsent).not.toHaveBeenCalled();
  });

  it('rejects a closed execution', async () => {
    sourceReader.findExecution.mockResolvedValue({
      ...baseExecution,
      status: 'CLOSED',
    });

    await expect(useCase.execute({ actorId: 'actor-1', executionId: 'exec-1' })).rejects.toThrow(
      PlanAssessmentExecutionFrozenError,
    );

    expect(planRepository.createIfAbsent).not.toHaveBeenCalled();
  });

  it('denies without plan_assessment.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'actor-1', executionId: 'exec-1' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });
});
