import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { PlanAssessment } from '../domain/entities/plan-assessment.js';
import type { PlanAssessmentItem } from '../domain/entities/plan-assessment-item.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import { GetPlanAssessmentUseCase } from './get-plan-assessment.js';

describe('GetPlanAssessmentUseCase', () => {
  let planRepository: MockProxy<PlanAssessmentRepository>;
  let itemRepository: MockProxy<PlanAssessmentItemRepository>;
  let sourceReader: MockProxy<PlanAssessmentSourceReader>;
  let defaultsReader: MockProxy<PlanAssessmentDefaultsReader>;
  let permissionChecker: MockProxy<PlanAssessmentPermissionChecker>;
  let useCase: GetPlanAssessmentUseCase;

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

  beforeEach(() => {
    planRepository = mock<PlanAssessmentRepository>();
    itemRepository = mock<PlanAssessmentItemRepository>();
    sourceReader = mock<PlanAssessmentSourceReader>();
    defaultsReader = mock<PlanAssessmentDefaultsReader>();
    permissionChecker = mock<PlanAssessmentPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    sourceReader.findExecution.mockResolvedValue(baseExecution);
    sourceReader.listAttributes.mockResolvedValue([
      { id: 'ag-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
    ]);
    sourceReader.listAlignedCourses.mockResolvedValue([
      { attributeId: 'ag-1', courseId: 'course-1', cycle: 5, code: 'SI-501', name: 'Curso 1' },
    ]);
    defaultsReader.resolve.mockResolvedValue({ directWeight: 70, indirectWeight: 30, target: 70 });

    useCase = new GetPlanAssessmentUseCase({
      planRepository,
      itemRepository,
      sourceReader,
      defaultsReader,
      permissionChecker,
    });
  });

  it('returns the view of an execution without plan', async () => {
    planRepository.findByExecution.mockResolvedValue(null);

    const result = await useCase.execute({
      actorId: 'actor-1',
      executionId: 'exec-1',
    });

    expect(result.view.plan).toBeNull();
    expect(result.view.items).toEqual([]);
    expect(result.view.defaults).toEqual({ directWeight: 70, indirectWeight: 30, target: 70 });
    expect(result.view.attributes[0]?.weightSum).toBe(0);
    expect(itemRepository.listByPlan).not.toHaveBeenCalled();
  });

  it('returns rows, aligned courses and weight sums', async () => {
    const plan: PlanAssessment = {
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
    const items: PlanAssessmentItem[] = [
      {
        id: 'item-1',
        planId: 'plan-1',
        attributeId: 'ag-1',
        measurementType: 'DIRECT',
        focus: 'Enfoque',
        weight: 70,
        method: 'Rúbrica',
        courses: [{ id: 'course-1', code: 'SI-501', name: 'Curso 1' }],
        evidence: 'Informe',
        responsible: 'Docente',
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
        focus: 'Percepción',
        weight: 30,
        method: 'Encuesta',
        courses: [],
        evidence: 'Resultados',
        responsible: 'Comité',
        frequency: 'Anual',
        target: 70,
        createdBy: 'actor-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    planRepository.findByExecution.mockResolvedValue(plan);
    itemRepository.listByPlan.mockResolvedValue(items);

    const result = await useCase.execute({
      actorId: 'actor-1',
      executionId: 'exec-1',
    });

    expect(result.view.plan?.id).toBe('plan-1');
    expect(result.view.items).toHaveLength(2);
    expect(result.view.alignedCourses).toHaveLength(1);
    expect(result.view.attributes[0]?.weightSum).toBe(100);
  });

  it('denies without plan_assessment.ver', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'actor-1', executionId: 'exec-1' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(sourceReader.findExecution).not.toHaveBeenCalled();
  });
});
