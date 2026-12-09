import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import {
  NoResultsDataError,
  ResultsClosedError,
  ResultsSemesterNotFoundError,
  ResultsVersionConflictError,
} from '../domain/errors/results-errors.js';
import {
  createResultsTestDoubles,
  SEMESTER,
  storedRow,
} from '../../../test/factories/results-doubles.js';
import { RecalculateAttributeResultsUseCase } from './recalculate-attribute-results.js';

function setup() {
  const doubles = createResultsTestDoubles();
  const useCase = new RecalculateAttributeResultsUseCase({
    permissionChecker: doubles.permissionChecker,
    semesterReader: doubles.semesterReader,
    repository: doubles.repository,
    calculator: doubles.calculator,
    unitOfWork: doubles.unitOfWork,
    auditLogger: doubles.auditLogger,
  });
  return { ...doubles, useCase };
}

const command = { semesterCode: '2026-I', baseVersion: 1, actorId: 'actor-1' };

describe('RecalculateAttributeResultsUseCase (HU-061, T-061-17)', () => {
  it('inserts version N+1 and audits UPDATE with the previous and the new summary', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow({ combinedAchievement: 50 })]);

    const result = await t.useCase.execute({ ...command, ip: '10.0.0.9' });

    expect(result).toMatchObject({ version: 2, closed: false });
    expect(result.results[0]).toMatchObject({ combinedAchievement: 74 });
    expect(t.repository.lockSemester).toHaveBeenCalledWith(SEMESTER.id);
    expect(t.repository.insertVersion).toHaveBeenCalledWith(
      expect.objectContaining({ semesterId: SEMESTER.id, version: 2, calculatedBy: 'actor-1' }),
    );
    expect(t.auditLogger.events).toHaveLength(1);
    expect(t.auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      entity: 'AttributeResult',
      entityId: SEMESTER.id,
      actor: 'actor-1',
      before: { version: 1, results: [expect.objectContaining({ combined: 50 })] },
      after: { version: 2, results: [expect.objectContaining({ combined: 74 })] },
    });
  });

  it('creates version 1 and audits CREATE when there was nothing stored yet', async () => {
    const t = setup();

    const result = await t.useCase.execute({ ...command, baseVersion: 0 });

    expect(result.version).toBe(1);
    expect(t.auditLogger.events[0]).toMatchObject({ action: 'CREATE', before: null });
  });

  it('uses the parameters in force now and keeps the old snapshot out of the new version', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow()]);
    t.parametersReader.resolveAll.mockResolvedValue({
      PESO_DIRECTA: 50,
      PESO_INDIRECTA: 50,
      META_AG: 80,
    });

    const result = await t.useCase.execute(command);

    expect(result.results[0]).toMatchObject({ combinedAchievement: 70, meetsTarget: false });
    expect(result.results[0]?.parametersSnapshot).toMatchObject({
      weights: { direct: 50, indirect: 50 },
      target: { value: 80, source: 'META_AG' },
    });
  });

  it('rejects a stale base version without inserting or auditing', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow({ version: 3 })]);

    await expect(t.useCase.execute({ ...command, baseVersion: 2 })).rejects.toBeInstanceOf(
      ResultsVersionConflictError,
    );

    expect(t.repository.insertVersion).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('rejects a base version ahead of the stored one', async () => {
    const t = setup();

    await expect(t.useCase.execute({ ...command, baseVersion: 1 })).rejects.toBeInstanceOf(
      ResultsVersionConflictError,
    );
  });

  it('rejects a closed semester before touching anything', async () => {
    const t = setup();
    t.semesterReader.findByCode.mockResolvedValue({ ...SEMESTER, closed: true });

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ResultsClosedError);

    expect(t.repository.lockSemester).not.toHaveBeenCalled();
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
  });

  it('fails with a typed error when there is no data to calculate', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow()]);
    t.directReader.listBySemester.mockResolvedValue([]);
    t.indirectReader.listBySemester.mockResolvedValue([]);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(NoResultsDataError);

    expect(t.repository.insertVersion).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('explains the measurements pending annex 11 when there is nothing else to calculate', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow()]);
    t.directReader.listBySemester.mockResolvedValue([
      {
        attributeId: 'attr-1',
        achieved: 0,
        evaluated: 0,
        thresholds: [],
        measurementsConsidered: 0,
        pendingMeasurements: 2,
      },
    ]);
    t.indirectReader.listBySemester.mockResolvedValue([]);

    const failure = await t.useCase.execute(command).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(NoResultsDataError);
    expect((failure as Error).message).toContain('2 mediciones revisadas sin Anexo 11 generado');
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
  });

  it('keeps the generic message when no measurement is reviewed', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow()]);
    t.directReader.listBySemester.mockResolvedValue([]);
    t.indirectReader.listBySemester.mockResolvedValue([]);

    const failure = await t.useCase.execute(command).catch((error: unknown) => error);

    expect((failure as Error).message).toContain('aún no tiene mediciones revisadas');
    expect((failure as Error).message).not.toContain('Anexo 11');
  });

  it('denies the request when the permission is missing', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'resultado.recalcular', scope: 'GLOBAL' }),
    );
    expect(t.semesterReader.findByCode).not.toHaveBeenCalled();
    expect(t.repository.insertVersion).not.toHaveBeenCalled();
  });

  it('fails with a typed error when the semester does not exist', async () => {
    const t = setup();
    t.semesterReader.findByCode.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ResultsSemesterNotFoundError);
  });
});
