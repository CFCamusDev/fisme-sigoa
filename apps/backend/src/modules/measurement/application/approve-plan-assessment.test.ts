import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { PlanAssessment } from '../domain/entities/plan-assessment.js';
import type { PlanAssessmentItem } from '../domain/entities/plan-assessment-item.js';
import {
  PlanAssessmentAlreadyApprovedError,
  PlanAssessmentExecutionFrozenError,
  PlanAssessmentNotFoundError,
  PlanAssessmentNotReadyError,
} from '../domain/errors/plan-assessment-errors.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import { ApprovePlanAssessmentUseCase } from './approve-plan-assessment.js';

describe('ApprovePlanAssessmentUseCase', () => {
  let planRepository: MockProxy<PlanAssessmentRepository>;
  let itemRepository: MockProxy<PlanAssessmentItemRepository>;
  let sourceReader: MockProxy<PlanAssessmentSourceReader>;
  let defaultsReader: MockProxy<PlanAssessmentDefaultsReader>;
  let permissionChecker: MockProxy<PlanAssessmentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: ApprovePlanAssessmentUseCase;

  const NOW = new Date('2026-07-01T15:00:00.000Z');

  const draftPlan: PlanAssessment = {
    id: 'plan-1',
    executionId: 'exec-1',
    semesterId: 'sem-1',
    catalogVersionId: 'cat-1',
    status: 'DRAFT',
    approvedBy: null,
    approvedAt: null,
    createdBy: 'member-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const baseExecution = {
    id: 'exec-1',
    programId: 'prog-1',
    type: 'P622',
    name: 'Medición directa 2026-II',
    status: 'IN_PROGRESS',
    semester: { id: 'sem-1', code: '2026-II' },
    catalogVersion: { id: 'cat-1', number: 1 },
  };

  const baseAttributes = [
    { id: 'ag-1', code: 'AG-C01', name: 'Resolución de problemas', order: 1 },
    { id: 'ag-2', code: 'AG-C02', name: 'Diseño de ingeniería', order: 2 },
  ];

  const baseAlignedCourses = [
    { attributeId: 'ag-1', courseId: 'course-1', cycle: 5, code: 'SI-501', name: 'Ingeniería' },
    { attributeId: 'ag-2', courseId: 'course-2', cycle: 6, code: 'SI-601', name: 'Arquitectura' },
  ];

  function makeCompleteItems(): PlanAssessmentItem[] {
    return [
      {
        id: 'item-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        measurementType: 'DIRECT',
        focus: 'Enfoque 1',
        weight: 70,
        method: 'Rúbrica',
        courses: [{ id: 'course-1', code: 'SI-501', name: 'Ingeniería' }],
        evidence: 'Informe',
        responsible: 'Docente',
        frequency: 'Semestral',
        target: 70,
        createdBy: 'member-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'item-2',
        planId: 'plan-1',
        attributeId: 'ag-1',
        measurementType: 'INDIRECT',
        focus: 'Percepción 1',
        weight: 30,
        method: 'Encuesta',
        courses: [],
        evidence: 'Reporte',
        responsible: 'Comité',
        frequency: 'Anual',
        target: 70,
        createdBy: 'member-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'item-3',
        planId: 'plan-1',
        attributeId: 'ag-2',
        measurementType: 'DIRECT',
        focus: 'Enfoque 2',
        weight: 60,
        method: 'Rúbrica',
        courses: [{ id: 'course-2', code: 'SI-601', name: 'Arquitectura' }],
        evidence: 'Proyecto',
        responsible: 'Docente',
        frequency: 'Semestral',
        target: 75,
        createdBy: 'member-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'item-4',
        planId: 'plan-1',
        attributeId: 'ag-2',
        measurementType: 'INDIRECT',
        focus: 'Percepción 2',
        weight: 40,
        method: 'Encuesta',
        courses: [],
        evidence: 'Reporte',
        responsible: 'Comité',
        frequency: 'Anual',
        target: 75,
        createdBy: 'member-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
  }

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
    planRepository.findByIdForUpdate.mockResolvedValue(draftPlan);
    sourceReader.findExecution.mockResolvedValue(baseExecution);
    sourceReader.listAttributes.mockResolvedValue(baseAttributes);
    sourceReader.listAlignedCourses.mockResolvedValue(baseAlignedCourses);
    defaultsReader.resolve.mockResolvedValue({ directWeight: 70, indirectWeight: 30, target: 70 });
    itemRepository.listByPlan.mockResolvedValue(makeCompleteItems());
    planRepository.approve.mockResolvedValue({
      ...draftPlan,
      status: 'APPROVED',
      approvedBy: 'president-1',
      approvedAt: NOW,
      updatedBy: 'president-1',
      updatedAt: NOW,
    });

    useCase = new ApprovePlanAssessmentUseCase({
      planRepository,
      itemRepository,
      sourceReader,
      defaultsReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => NOW,
    });
  });

  it('approves a complete plan and audits before and after', async () => {
    const result = await useCase.execute({
      actorId: 'president-1',
      planId: 'plan-1',
    });

    expect(result.view.plan?.status).toBe('APPROVED');
    expect(result.view.plan?.approvedBy).toBe('president-1');
    expect(result.view.plan?.approvedAt).toBe(NOW.toISOString());

    expect(planRepository.approve).toHaveBeenCalledWith({
      id: 'plan-1',
      approvedBy: 'president-1',
      approvedAt: NOW,
    });

    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]?.action).toBe('UPDATE');
    expect(auditLogger.events[0]?.entity).toBe('PlanAssessment');
    expect(auditLogger.events[0]?.before).toEqual({ status: 'DRAFT' });
    expect(auditLogger.events[0]?.after).toMatchObject({
      status: 'APPROVED',
      approvedBy: 'president-1',
      approvedAt: NOW.toISOString(),
      weightsByAttribute: [
        { attributeId: 'ag-1', code: 'AG-C01', weightSum: 100 },
        { attributeId: 'ag-2', code: 'AG-C02', weightSum: 100 },
      ],
    });
  });

  it('refuses to approve and leaves the plan in draft when weights do not add up', async () => {
    const items = makeCompleteItems();
    items[0] = { ...items[0]!, weight: 50 };
    itemRepository.listByPlan.mockResolvedValue(items);

    await expect(useCase.execute({ actorId: 'president-1', planId: 'plan-1' })).rejects.toThrow(
      PlanAssessmentNotReadyError,
    );

    expect(planRepository.approve).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('lists every attribute with missing rows, missing target or wrong sum', async () => {
    const items = makeCompleteItems().slice(0, 1);
    items[0] = { ...items[0]!, weight: 50 };
    itemRepository.listByPlan.mockResolvedValue(items);

    let capturedError: PlanAssessmentNotReadyError | undefined;
    try {
      await useCase.execute({ actorId: 'president-1', planId: 'plan-1' });
    } catch (error) {
      if (error instanceof PlanAssessmentNotReadyError) {
        capturedError = error;
      }
    }

    expect(capturedError).toBeInstanceOf(PlanAssessmentNotReadyError);
    expect(capturedError?.details).toEqual([
      {
        path: 'attributes.AG-C01',
        message:
          'AG-C01: falta la fila de medición indirecta; los pesos suman 50 % (deben sumar 100 %).',
      },
      {
        path: 'attributes.AG-C02',
        message:
          'AG-C02: falta la fila de medición directa; falta la fila de medición indirecta; los pesos suman 0 % (deben sumar 100 %).',
      },
    ]);
  });

  it('rejects a direct course that is no longer aligned', async () => {
    sourceReader.listAlignedCourses.mockResolvedValue([
      { attributeId: 'ag-2', courseId: 'course-2', cycle: 6, code: 'SI-601', name: 'Arquitectura' },
    ]);

    let capturedError: PlanAssessmentNotReadyError | undefined;
    try {
      await useCase.execute({ actorId: 'president-1', planId: 'plan-1' });
    } catch (error) {
      if (error instanceof PlanAssessmentNotReadyError) {
        capturedError = error;
      }
    }

    expect(capturedError).toBeInstanceOf(PlanAssessmentNotReadyError);
    expect(capturedError?.details).toEqual([
      {
        path: 'courses',
        message: 'AG-C01: el curso SI-501 ya no está alineado en la matriz vigente.',
      },
    ]);
    expect(planRepository.approve).not.toHaveBeenCalled();
  });

  it('refuses to approve twice', async () => {
    planRepository.findByIdForUpdate.mockResolvedValue({
      ...draftPlan,
      status: 'APPROVED',
      approvedBy: 'president-0',
      approvedAt: NOW,
    });

    await expect(useCase.execute({ actorId: 'president-1', planId: 'plan-1' })).rejects.toThrow(
      PlanAssessmentAlreadyApprovedError,
    );

    expect(planRepository.approve).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a frozen execution', async () => {
    sourceReader.findExecution.mockResolvedValue({
      ...baseExecution,
      status: 'CLOSED',
    });

    await expect(useCase.execute({ actorId: 'president-1', planId: 'plan-1' })).rejects.toThrow(
      PlanAssessmentExecutionFrozenError,
    );

    expect(planRepository.approve).not.toHaveBeenCalled();
  });

  it('denies without plan_assessment.aprobar and writes nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'member-1', planId: 'plan-1' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(planRepository.approve).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a missing plan', async () => {
    planRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({ actorId: 'president-1', planId: 'plan-missing' }),
    ).rejects.toThrow(PlanAssessmentNotFoundError);
  });
});
