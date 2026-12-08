import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { ResultsSemesterNotFoundError } from '../domain/errors/results-errors.js';
import { CalculateAttributeResultsUseCase } from './calculate-attribute-results.js';
import {
  createResultsTestDoubles,
  SEMESTER,
  storedRow,
} from '../../../test/factories/results-doubles.js';

function setup() {
  const doubles = createResultsTestDoubles();
  const useCase = new CalculateAttributeResultsUseCase({
    permissionChecker: doubles.permissionChecker,
    semesterReader: doubles.semesterReader,
    repository: doubles.repository,
    calculator: doubles.calculator,
    unitOfWork: doubles.unitOfWork,
    auditLogger: doubles.auditLogger,
  });
  return { ...doubles, useCase };
}

const command = { semesterCode: '2026-I', actorId: 'actor-1' };

describe('CalculateAttributeResultsUseCase (HU-061, T-061-16)', () => {
  it('persists the combined achievement computed with the plan weights', async () => {
    const t = setup();
    t.goalReader.listBySemester.mockResolvedValue([
      { attributeId: 'ag-1', weights: { direct: 50, indirect: 50 }, target: 65 },
    ]);

    const result = await t.useCase.execute(command);

    expect(result.version).toBe(1);
    expect(result.results[0]).toMatchObject({
      attributeId: 'ag-1',
      directAchievement: 80,
      indirectAchievement: 60,
      combinedAchievement: 70,
      target: 65,
      meetsTarget: true,
      incomplete: false,
    });
    expect(result.results[0]?.parametersSnapshot).toMatchObject({
      weights: { direct: 50, indirect: 50, source: 'PLAN_ASSESSMENT' },
      target: { value: 65, source: 'PLAN_ASSESSMENT' },
    });
    expect(t.repository.insertVersion).toHaveBeenCalledOnce();
  });

  it('combines 80 percent direct and 60 percent indirect into 74 percent with the default weights', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result.results[0]).toMatchObject({ combinedAchievement: 74, meetsTarget: true });
    expect(result.results[0]?.parametersSnapshot).toMatchObject({
      weights: { direct: 70, indirect: 30, source: 'PARAMETERS' },
      target: { value: 70, source: 'META_AG' },
    });
  });

  it('flags an attribute without indirect measurement as incomplete', async () => {
    const t = setup();
    t.indirectReader.listBySemester.mockResolvedValue([]);

    const result = await t.useCase.execute(command);

    expect(result.results[0]).toMatchObject({
      directAchievement: 80,
      indirectAchievement: null,
      combinedAchievement: 80,
      incomplete: true,
    });
  });

  it('reports the reviewed measurements that still lack an annex 11', async () => {
    const t = setup();
    t.directReader.listBySemester.mockResolvedValue([
      {
        attributeId: 'ag-1',
        achieved: 8,
        evaluated: 10,
        thresholds: [14],
        measurementsConsidered: 1,
        pendingMeasurements: 2,
      },
    ]);

    const result = await t.useCase.execute(command);

    expect(result.results[0]?.parametersSnapshot.pendingMeasurements).toBe(2);
  });

  it('inserts version 1 and audits CREATE in the same unit of work', async () => {
    const t = setup();

    await t.useCase.execute({ ...command, ip: '10.0.0.9' });

    expect(t.repository.lockSemester).toHaveBeenCalledWith(SEMESTER.id);
    expect(t.repository.insertVersion).toHaveBeenCalledWith(
      expect.objectContaining({ semesterId: SEMESTER.id, version: 1, calculatedBy: 'actor-1' }),
    );
    expect(t.auditLogger.events).toHaveLength(1);
    expect(t.auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'AttributeResult',
      entityId: SEMESTER.id,
      actor: 'actor-1',
      before: null,
    });
  });

  it('returns the stored result with its snapshot after the parameters change', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow()]);
    t.parametersReader.resolveAll.mockResolvedValue({
      PESO_DIRECTA: 10,
      PESO_INDIRECTA: 90,
      META_AG: 99,
    });

    const result = await t.useCase.execute(command);

    expect(result.results[0]).toMatchObject({ combinedAchievement: 74, target: 70 });
    expect(result.results[0]?.parametersSnapshot.weights).toEqual({
      direct: 70,
      indirect: 30,
      source: 'PARAMETERS',
    });
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
    expect(t.directReader.listBySemester).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('keeps showing the stored values of a closed semester', async () => {
    const t = setup();
    t.semesterReader.findByCode.mockResolvedValue({ ...SEMESTER, closed: true });
    t.repository.listCurrent.mockResolvedValue([storedRow({ version: 3 })]);

    const result = await t.useCase.execute(command);

    expect(result).toMatchObject({ closed: true, version: 3 });
  });

  it('does not persist anything when there is no measurement to calculate', async () => {
    const t = setup();
    t.directReader.listBySemester.mockResolvedValue([]);
    t.indirectReader.listBySemester.mockResolvedValue([]);

    const result = await t.useCase.execute(command);

    expect(result).toMatchObject({ version: 0, results: [], calculatedAt: null });
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('leaves out an attribute whose only source has no evaluated students', async () => {
    const t = setup();
    t.directReader.listBySemester.mockResolvedValue([
      {
        attributeId: 'ag-2',
        achieved: 0,
        evaluated: 0,
        thresholds: [],
        measurementsConsidered: 0,
        pendingMeasurements: 1,
      },
    ]);
    t.indirectReader.listBySemester.mockResolvedValue([]);

    const result = await t.useCase.execute(command);

    expect(result.results).toEqual([]);
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
  });

  it('denies the request without reading or writing anything when the permission is missing', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'resultado.ver', scope: 'GLOBAL' }),
    );
    expect(t.semesterReader.findByCode).not.toHaveBeenCalled();
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
  });

  it('fails with a typed error when the semester does not exist', async () => {
    const t = setup();
    t.semesterReader.findByCode.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ResultsSemesterNotFoundError);
    expect(t.repository.lockSemester).not.toHaveBeenCalled();
  });
});
