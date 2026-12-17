import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ImprovementAction } from '../domain/entities/improvement-action.js';
import type { ActionFollowUpRepository } from '../domain/ports/action-follow-up-repository.js';
import type { ActionImpactEvaluationRepository } from '../domain/ports/action-impact-evaluation-repository.js';
import type { ActionReportRepository } from '../domain/ports/action-report-repository.js';
import type { ImprovementActionLabelReader } from '../domain/ports/improvement-action-label-reader.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { GetImprovementActionUseCase } from './get-improvement-action.js';

function createUseCase() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
  const repository = mock<ImprovementActionRepository>();
  const followUpRepository = mock<ActionFollowUpRepository>();
  followUpRepository.listByAction.mockResolvedValue([]);
  const reportRepository = mock<ActionReportRepository>();
  reportRepository.findByAction.mockResolvedValue(null);
  const evaluationRepository = mock<ActionImpactEvaluationRepository>();
  evaluationRepository.findByAction.mockResolvedValue(null);
  const labelReader = mock<ImprovementActionLabelReader>();

  const useCase = new GetImprovementActionUseCase({
    permissionChecker,
    repository,
    followUpRepository,
    reportRepository,
    evaluationRepository,
    labelReader,
  });

  return { useCase, repository, labelReader };
}

function makeAction(
  source:
    | { type: 'ATTRIBUTE_RESULT'; attributeResultId: string }
    | { type: 'MINUTES'; minutesId: string },
) {
  return ImprovementAction.restore({
    id: 'action-1',
    programId: 'prog-1',
    code: 'AM-EPIS-01/2027',
    year: 2027,
    sequence: 1,
    source,
    name: 'Reforzar laboratorio',
    description: 'Actualizar guías de práctica.',
    attributeIds: ['ag-1'],
    objectiveIds: ['oe-1'],
    deadline: new Date('2027-06-30T00:00:00.000Z'),
    resources: 'Horas docentes',
    goals: 'Superar 70 %',
    responsibleMemberId: 'member-1',
    status: 'APPROVED',
    planId: 'plan-1',
    startedAt: null,
    createdBy: 'user-1',
    createdAt: new Date('2027-03-10T15:00:00.000Z'),
    updatedAt: new Date('2027-03-10T15:00:00.000Z'),
  });
}

describe('GetImprovementActionUseCase (HU-096, T-096-06)', () => {
  it('returns resolved responsible, objectives, attributes and source', async () => {
    const { useCase, repository, labelReader } = createUseCase();
    repository.findById.mockResolvedValue(
      makeAction({ type: 'ATTRIBUTE_RESULT', attributeResultId: 'res-1' }),
    );
    labelReader.resolve.mockResolvedValue({
      responsible: { id: 'member-1', fullName: 'Elena Quispe', degree: 'Mg.' },
      objectives: [{ id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1' }],
      attributes: [{ id: 'ag-1', code: 'AG-C01', name: 'Conocimientos de ingeniería' }],
      source: {
        type: 'ATTRIBUTE_RESULT',
        attributeResult: {
          attributeCode: 'AG-C01',
          attributeName: 'Conocimientos de ingeniería',
          semesterCode: '2026-II',
          combinedAchievement: 64.5,
          target: 70,
        },
        minutes: null,
      },
    });

    const detail = await useCase.execute({ actionId: 'action-1', actorId: 'user-1' });

    expect(detail.responsible).toEqual({
      id: 'member-1',
      fullName: 'Elena Quispe',
      degree: 'Mg.',
    });
    expect(detail.objectives).toEqual([{ id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1' }]);
    expect(detail.attributes).toEqual([
      { id: 'ag-1', code: 'AG-C01', name: 'Conocimientos de ingeniería' },
    ]);
    expect(detail.source).toEqual({
      type: 'ATTRIBUTE_RESULT',
      attributeResult: {
        attributeCode: 'AG-C01',
        attributeName: 'Conocimientos de ingeniería',
        semesterCode: '2026-II',
        combinedAchievement: 64.5,
        target: 70,
      },
      minutes: null,
    });
  });

  it('resolves the origin minutes when the action comes from minutes', async () => {
    const { useCase, repository, labelReader } = createUseCase();
    repository.findById.mockResolvedValue(makeAction({ type: 'MINUTES', minutesId: 'min-1' }));
    labelReader.resolve.mockResolvedValue({
      responsible: { id: 'member-1', fullName: 'Elena Quispe', degree: 'Mg.' },
      objectives: [{ id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1' }],
      attributes: [{ id: 'ag-1', code: 'AG-C01', name: 'Conocimientos de ingeniería' }],
      source: {
        type: 'MINUTES',
        attributeResult: null,
        minutes: {
          id: 'min-1',
          sessionId: 'sess-1',
          number: 'AM-EPIS-02/2026',
          status: 'SIGNED',
          replacedByNumber: null,
        },
      },
    });

    const detail = await useCase.execute({ actionId: 'action-1', actorId: 'user-1' });

    expect(detail.source).toEqual({
      type: 'MINUTES',
      attributeResult: null,
      minutes: {
        id: 'min-1',
        sessionId: 'sess-1',
        number: 'AM-EPIS-02/2026',
        status: 'SIGNED',
        replacedByNumber: null,
      },
    });
  });

  it('returns a null source result and null minutes when the origin minutes is missing', async () => {
    const { useCase, repository, labelReader } = createUseCase();
    repository.findById.mockResolvedValue(makeAction({ type: 'MINUTES', minutesId: 'min-1' }));
    labelReader.resolve.mockResolvedValue({
      responsible: { id: 'member-1', fullName: 'Elena Quispe', degree: 'Mg.' },
      objectives: [{ id: 'oe-1', code: 'OEP1', statement: 'Objetivo 1' }],
      attributes: [{ id: 'ag-1', code: 'AG-C01', name: 'Conocimientos de ingeniería' }],
      source: {
        type: 'MINUTES',
        attributeResult: null,
        minutes: null,
      },
    });

    const detail = await useCase.execute({ actionId: 'action-1', actorId: 'user-1' });

    expect(detail.source).toEqual({ type: 'MINUTES', attributeResult: null, minutes: null });
  });
});
