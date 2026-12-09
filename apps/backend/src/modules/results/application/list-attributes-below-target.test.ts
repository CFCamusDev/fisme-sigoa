import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import {
  createResultsTestDoubles,
  SEMESTER,
  storedRow,
} from '../../../test/factories/results-doubles.js';
import { ResultsSemesterNotFoundError } from '../domain/errors/results-errors.js';
import { ListAttributesBelowTargetUseCase } from './list-attributes-below-target.js';

function setup() {
  const doubles = createResultsTestDoubles();
  const useCase = new ListAttributesBelowTargetUseCase({
    permissionChecker: doubles.permissionChecker,
    semesterReader: doubles.semesterReader,
    repository: doubles.repository,
  });
  return { ...doubles, useCase };
}

const command = { semesterCode: '2026-I', actorId: 'actor-1' };

describe('ListAttributesBelowTargetUseCase (HU-062, T-062-09)', () => {
  it('lists the attribute with 65 percent against a 70 percent target', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([
      storedRow({ id: 'row-9', combinedAchievement: 65, target: 70, meetsTarget: false }),
    ]);

    const result = await t.useCase.execute(command);

    expect(result).toEqual({
      semesterCode: '2026-I',
      version: 1,
      closed: false,
      items: [
        {
          attributeResultId: 'row-9',
          attributeId: 'ag-1',
          attributeCode: 'AG-C01',
          attributeName: 'Atributo 1',
          combinedAchievement: 65,
          target: 70,
          shortfall: 5,
          incomplete: false,
        },
      ],
    });
  });

  it('omits attributes that meet the target', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([
      storedRow({ id: 'row-1', attributeId: 'ag-1', combinedAchievement: 70, target: 70 }),
      storedRow({ id: 'row-2', attributeId: 'ag-2', combinedAchievement: 60, target: 70 }),
    ]);

    const result = await t.useCase.execute(command);

    expect(result.items.map((item) => item.attributeId)).toEqual(['ag-2']);
  });

  it('keeps the incomplete flag of an attribute below the target', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([
      storedRow({ combinedAchievement: 50, target: 70, incomplete: true }),
    ]);

    const result = await t.useCase.execute(command);

    expect(result.items[0]).toMatchObject({ incomplete: true, shortfall: 20 });
  });

  it('returns version 0 and no items when the semester has no result', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result).toEqual({ semesterCode: '2026-I', version: 0, closed: false, items: [] });
  });

  it('reports a closed semester', async () => {
    const t = setup();
    t.semesterReader.findByCode.mockResolvedValue({ ...SEMESTER, closed: true });
    t.repository.listCurrent.mockResolvedValue([storedRow({ combinedAchievement: 40 })]);

    const result = await t.useCase.execute(command);

    expect(result.closed).toBe(true);
    expect(result.items).toHaveLength(1);
  });

  it('does not persist nor audit anything', async () => {
    const t = setup();
    t.repository.listCurrent.mockResolvedValue([storedRow({ combinedAchievement: 40 })]);

    await t.useCase.execute(command);

    expect(t.repository.insertVersion).not.toHaveBeenCalled();
    expect(t.repository.lockSemester).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('denies access without resultado.ver and reads nothing', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'resultado.ver', scope: 'GLOBAL' }),
    );
    expect(t.semesterReader.findByCode).not.toHaveBeenCalled();
    expect(t.repository.listCurrent).not.toHaveBeenCalled();
  });

  it('fails with a typed error when the semester does not exist', async () => {
    const t = setup();
    t.semesterReader.findByCode.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ResultsSemesterNotFoundError);
    expect(t.repository.listCurrent).not.toHaveBeenCalled();
  });
});
