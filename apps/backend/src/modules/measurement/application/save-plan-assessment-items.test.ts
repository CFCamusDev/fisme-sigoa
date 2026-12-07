import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ConflictError, ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { PlanAssessment } from '../domain/entities/plan-assessment.js';
import type { PlanAssessmentItem } from '../domain/entities/plan-assessment-item.js';
import {
  PlanAssessmentExecutionFrozenError,
  PlanAssessmentNotEditableError,
  PlanAssessmentNotFoundError,
} from '../domain/errors/plan-assessment-errors.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import { SavePlanAssessmentItemsUseCase } from './save-plan-assessment-items.js';

describe('SavePlanAssessmentItemsUseCase', () => {
  let planRepository: MockProxy<PlanAssessmentRepository>;
  let itemRepository: MockProxy<PlanAssessmentItemRepository>;
  let sourceReader: MockProxy<PlanAssessmentSourceReader>;
  let defaultsReader: MockProxy<PlanAssessmentDefaultsReader>;
  let permissionChecker: MockProxy<PlanAssessmentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: SavePlanAssessmentItemsUseCase;

  const NOW = new Date('2026-06-01T12:00:00Z');

  const basePlan: PlanAssessment = {
    id: 'plan-1',
    executionId: 'exec-1',
    semesterId: 'sem-1',
    catalogVersionId: 'cat-1',
    status: 'DRAFT',
    approvedBy: null,
    approvedAt: null,
    createdBy: 'actor-0',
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
    { id: 'ag-2', code: 'AG-C02', name: 'Diseño', order: 2 },
  ];

  const baseAlignedCourses = [
    { attributeId: 'ag-1', courseId: 'course-1', cycle: 5, code: 'SI-501', name: 'Ingeniería' },
  ];

  const baseDefaults = { directWeight: 70, indirectWeight: 30, target: 70 };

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
    planRepository.findByIdForUpdate.mockResolvedValue(basePlan);
    sourceReader.findExecution.mockResolvedValue(baseExecution);
    sourceReader.listAttributes.mockResolvedValue(baseAttributes);
    sourceReader.listAlignedCourses.mockResolvedValue(baseAlignedCourses);
    defaultsReader.resolve.mockResolvedValue(baseDefaults);
    itemRepository.listByPlan.mockResolvedValue([]);
    itemRepository.applyAttributeChanges.mockResolvedValue(undefined);

    useCase = new SavePlanAssessmentItemsUseCase({
      planRepository,
      itemRepository,
      sourceReader,
      defaultsReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('saves the direct and indirect rows with the default target and audits before and after', async () => {
    const savedItems: PlanAssessmentItem[] = [
      {
        id: 'item-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        measurementType: 'DIRECT',
        focus: 'Evaluación sumativa',
        weight: 70,
        method: 'Rúbrica',
        courses: [{ id: 'course-1', code: 'SI-501', name: 'Ingeniería' }],
        evidence: 'Informe de proyecto',
        responsible: 'Docente del curso',
        frequency: 'Semestral',
        target: 70,
        createdBy: 'actor-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'item-2',
        planId: 'plan-1',
        attributeId: 'ag-1',
        measurementType: 'INDIRECT',
        focus: 'Percepción de egresados',
        weight: 30,
        method: 'Encuesta',
        courses: [],
        evidence: 'Reporte de encuesta',
        responsible: 'Comité de Calidad',
        frequency: 'Anual',
        target: 70,
        createdBy: 'actor-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    itemRepository.listByPlan.mockResolvedValueOnce([]).mockResolvedValueOnce(savedItems);

    const result = await useCase.execute({
      actorId: 'actor-1',
      planId: 'plan-1',
      attributeId: 'ag-1',
      items: [
        {
          measurementType: 'DIRECT',
          focus: 'Evaluación sumativa',
          method: 'Rúbrica',
          courseIds: ['course-1'],
          evidence: 'Informe de proyecto',
          responsible: 'Docente del curso',
          frequency: 'Semestral',
        },
        {
          measurementType: 'INDIRECT',
          focus: 'Percepción de egresados',
          method: 'Encuesta',
          courseIds: [],
          evidence: 'Reporte de encuesta',
          responsible: 'Comité de Calidad',
          frequency: 'Anual',
        },
      ],
    });

    expect(result.changed).toBe(true);
    expect(result.view.items).toHaveLength(2);
    expect(result.view.attributes[0]?.weightSum).toBe(100);
    expect(itemRepository.applyAttributeChanges).toHaveBeenCalledTimes(1);

    expect(auditLogger.entries).toHaveLength(1);
    expect(auditLogger.entries[0]?.action).toBe('UPDATE');
    expect(auditLogger.entries[0]?.entity).toBe('PlanAssessment');
    expect(auditLogger.entries[0]?.before).toEqual({ attributeId: 'ag-1', items: [] });
    expect(auditLogger.entries[0]?.after).toMatchObject({
      attributeId: 'ag-1',
      items: [
        { measurementType: 'DIRECT', weight: 70, target: 70 },
        { measurementType: 'INDIRECT', weight: 30, target: 70 },
      ],
    });
  });

  it('keeps the target given by the user', async () => {
    await useCase.execute({
      actorId: 'actor-1',
      planId: 'plan-1',
      attributeId: 'ag-1',
      items: [
        {
          measurementType: 'DIRECT',
          focus: 'Evaluación sumativa',
          weight: 65,
          method: 'Rúbrica',
          courseIds: ['course-1'],
          evidence: 'Informe',
          responsible: 'Docente',
          frequency: 'Semestral',
          target: 85,
        },
      ],
    });

    expect(itemRepository.applyAttributeChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        toUpsert: [
          expect.objectContaining({
            weight: 65,
            target: 85,
          }),
        ],
      }),
    );
  });

  it('rejects saving rows once the plan is approved', async () => {
    planRepository.findByIdForUpdate.mockResolvedValue({
      ...basePlan,
      status: 'APPROVED',
      approvedBy: 'president-1',
      approvedAt: NOW,
    });

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        items: [],
      }),
    ).rejects.toThrow(PlanAssessmentNotEditableError);

    expect(itemRepository.applyAttributeChanges).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('rejects a frozen execution', async () => {
    sourceReader.findExecution.mockResolvedValue({
      ...baseExecution,
      status: 'CLOSED',
    });

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        items: [],
      }),
    ).rejects.toThrow(PlanAssessmentExecutionFrozenError);

    expect(itemRepository.applyAttributeChanges).not.toHaveBeenCalled();
  });

  it('denies without plan_assessment.editar and writes nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        items: [],
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(itemRepository.applyAttributeChanges).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('does not write or audit when nothing changed', async () => {
    const existingItem: PlanAssessmentItem = {
      id: 'item-1',
      planId: 'plan-1',
      attributeId: 'ag-1',
      measurementType: 'DIRECT',
      focus: 'Evaluación sumativa',
      weight: 70,
      method: 'Rúbrica',
      courses: [{ id: 'course-1', code: 'SI-501', name: 'Ingeniería' }],
      evidence: 'Informe',
      responsible: 'Docente',
      frequency: 'Semestral',
      target: 70,
      createdBy: 'actor-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    itemRepository.listByPlan.mockResolvedValue([existingItem]);

    const result = await useCase.execute({
      actorId: 'actor-1',
      planId: 'plan-1',
      attributeId: 'ag-1',
      items: [
        {
          measurementType: 'DIRECT',
          focus: 'Evaluación sumativa',
          method: 'Rúbrica',
          courseIds: ['course-1'],
          evidence: 'Informe',
          responsible: 'Docente',
          frequency: 'Semestral',
        },
      ],
    });

    expect(result.changed).toBe(false);
    expect(itemRepository.applyAttributeChanges).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('rejects a missing plan', async () => {
    planRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        planId: 'plan-missing',
        attributeId: 'ag-1',
        items: [],
      }),
    ).rejects.toThrow(PlanAssessmentNotFoundError);
  });

  it('rejects when the semester parameters are not configured', async () => {
    defaultsReader.resolve.mockRejectedValue(
      new ConflictError('El parámetro «META_AG» no está configurado.'),
    );

    await expect(
      useCase.execute({
        actorId: 'actor-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        items: [],
      }),
    ).rejects.toThrow(ConflictError);

    expect(itemRepository.applyAttributeChanges).not.toHaveBeenCalled();
  });
});
