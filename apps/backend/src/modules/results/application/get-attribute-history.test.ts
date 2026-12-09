import { describe, expect, it } from 'vitest';
import { ATTRIBUTE_HISTORY_MAX_POINTS } from '@sigoa/shared';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { createResultsTestDoubles } from '../../../test/factories/results-doubles.js';
import type { AttributeHistoryEntry } from '../domain/entities/attribute-history.js';
import { ResultsAttributeNotFoundError } from '../domain/errors/results-errors.js';
import { GetAttributeHistoryUseCase } from './get-attribute-history.js';

function setup() {
  const doubles = createResultsTestDoubles();
  const useCase = new GetAttributeHistoryUseCase({
    permissionChecker: doubles.permissionChecker,
    attributeReader: doubles.attributeReader,
    repository: doubles.repository,
  });
  return { ...doubles, useCase };
}

const command = { attributeId: 'ag-1', actorId: 'actor-1' };

function entry(overrides: Partial<AttributeHistoryEntry> = {}): AttributeHistoryEntry {
  return {
    semesterCode: '2025-I',
    semesterStartDate: new Date('2025-03-01T00:00:00.000Z'),
    version: 1,
    directAchievement: 80,
    indirectAchievement: 60,
    combinedAchievement: 74,
    target: 70,
    meetsTarget: true,
    incomplete: false,
    ...overrides,
  };
}

describe('GetAttributeHistoryUseCase (HU-063, T-063-07)', () => {
  it('returns one point per semester in chronological order with its target', async () => {
    const t = setup();
    t.repository.listHistory.mockResolvedValue([
      entry({ semesterCode: '2025-I', combinedAchievement: 65, target: 70, meetsTarget: false }),
      entry({ semesterCode: '2025-II', version: 2, combinedAchievement: 72, target: 70 }),
    ]);

    const result = await t.useCase.execute(command);

    expect(result.attributeCode).toBe('AG-C01');
    expect(result.points.map((point) => point.semesterCode)).toEqual(['2025-I', '2025-II']);
    expect(result.points[0]).toEqual({
      semesterCode: '2025-I',
      version: 1,
      directAchievement: 80,
      indirectAchievement: 60,
      combinedAchievement: 65,
      target: 70,
      meetsTarget: false,
      incomplete: false,
    });
  });

  it('keeps the snapshot target of each semester', async () => {
    const t = setup();
    t.repository.listHistory.mockResolvedValue([
      entry({ semesterCode: '2025-I', target: 70 }),
      entry({ semesterCode: '2025-II', target: 75 }),
    ]);

    const result = await t.useCase.execute(command);

    expect(result.points.map((point) => point.target)).toEqual([70, 75]);
  });

  it('keeps the missing measurements of an incomplete semester', async () => {
    const t = setup();
    t.repository.listHistory.mockResolvedValue([
      entry({ directAchievement: null, indirectAchievement: null, incomplete: true }),
    ]);

    const result = await t.useCase.execute(command);

    expect(result.points[0]).toMatchObject({
      directAchievement: null,
      indirectAchievement: null,
      incomplete: true,
    });
  });

  it('returns no points when the attribute has no results', async () => {
    const t = setup();

    const result = await t.useCase.execute(command);

    expect(result).toEqual({
      attributeId: 'ag-1',
      attributeCode: 'AG-C01',
      attributeName: 'Atributo 1',
      points: [],
    });
  });

  it('asks the repository for the code of the attribute and at most the maximum of semesters', async () => {
    const t = setup();

    await t.useCase.execute(command);

    expect(t.repository.listHistory).toHaveBeenCalledWith('AG-C01', ATTRIBUTE_HISTORY_MAX_POINTS);
  });

  it('rejects an unknown attribute', async () => {
    const t = setup();
    t.attributeReader.findById.mockResolvedValue(null);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ResultsAttributeNotFoundError);
    expect(t.repository.listHistory).not.toHaveBeenCalled();
  });

  it('denies access without resultado.ver', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);
    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'resultado.ver', scope: 'GLOBAL' }),
    );
    expect(t.attributeReader.findById).not.toHaveBeenCalled();
    expect(t.repository.listHistory).not.toHaveBeenCalled();
  });

  it('does not write: no version is inserted nor a semester locked', async () => {
    const t = setup();
    t.repository.listHistory.mockResolvedValue([entry()]);

    await t.useCase.execute(command);

    expect(t.repository.insertVersion).not.toHaveBeenCalled();
    expect(t.repository.lockSemester).not.toHaveBeenCalled();
  });
});
