import { describe, expect, it } from 'vitest';
import type { Indicator } from '../entities/indicator.js';
import { InvalidIndicatorMappingError } from '../errors/indicator-errors.js';
import { formatIndicatorCode } from '../value-objects/indicator-code.js';
import {
  INDICATOR_LIMITS,
  calculateIndicatorMaxScore,
  findUnmappedCriteria,
  isIndicatorMappingComplete,
  planGroupedMapping,
  planIndicatorChanges,
  planOneToOneMapping,
} from './indicator-mapping.js';

function makeCriteria(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `crit-${index + 1}`,
    order: index + 1,
  }));
}

function makeIndicator(overrides: Partial<Indicator> & { id: string; code: string }): Indicator {
  const now = new Date('2026-06-01T00:00:00.000Z');
  return {
    instrumentId: 'inst-1',
    attributeId: 'attr-1',
    calculationMode: 'SUM',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('indicator-mapping domain policy (HU-056, T-056-12)', () => {
  it('formats codes from ID01 to ID30', () => {
    expect(formatIndicatorCode(1)).toBe('ID01');
    expect(formatIndicatorCode(9)).toBe('ID09');
    expect(formatIndicatorCode(10)).toBe('ID10');
    expect(formatIndicatorCode(30)).toBe('ID30');

    expect(() => formatIndicatorCode(0)).toThrow(InvalidIndicatorMappingError);
    expect(() => formatIndicatorCode(31)).toThrow(InvalidIndicatorMappingError);
    expect(() => formatIndicatorCode(1.5)).toThrow(InvalidIndicatorMappingError);
  });

  it('builds ID01 to ID05 for a five-criteria instrument in one-to-one mode', () => {
    const criteria = [
      { id: 'crit-3', order: 3 },
      { id: 'crit-1', order: 1 },
      { id: 'crit-5', order: 5 },
      { id: 'crit-2', order: 2 },
      { id: 'crit-4', order: 4 },
    ];

    const planned = planOneToOneMapping(criteria);

    expect(planned).toEqual([
      { code: 'ID01', criterionIds: ['crit-1'] },
      { code: 'ID02', criterionIds: ['crit-2'] },
      { code: 'ID03', criterionIds: ['crit-3'] },
      { code: 'ID04', criterionIds: ['crit-4'] },
      { code: 'ID05', criterionIds: ['crit-5'] },
    ]);
  });

  it('calculates the maximum score of each grouped indicator by sum and by average', () => {
    const criteria = makeCriteria(5);
    const planned = planGroupedMapping({
      criteria,
      groups: [
        { criterionIds: ['crit-1', 'crit-2'] },
        { criterionIds: ['crit-3', 'crit-4'] },
        { criterionIds: ['crit-5'] },
      ],
    });

    expect(planned).toEqual([
      { code: 'ID01', criterionIds: ['crit-1', 'crit-2'] },
      { code: 'ID02', criterionIds: ['crit-3', 'crit-4'] },
      { code: 'ID03', criterionIds: ['crit-5'] },
    ]);

    const maxByCriterion = new Map([
      ['crit-1', 4],
      ['crit-2', 5],
      ['crit-3', 3],
      ['crit-4', 4],
      ['crit-5', 4],
    ]);

    const sumScores = planned.map((item) =>
      calculateIndicatorMaxScore({
        calculationMode: 'SUM',
        criterionMaxScores: item.criterionIds.map((id) => maxByCriterion.get(id)!),
      }),
    );
    expect(sumScores).toEqual([9, 7, 4]);

    const avgScores = planned.map((item) =>
      calculateIndicatorMaxScore({
        calculationMode: 'AVERAGE',
        criterionMaxScores: item.criterionIds.map((id) => maxByCriterion.get(id)!),
      }),
    );
    expect(avgScores).toEqual([4.5, 3.5, 4]);

    expect(
      calculateIndicatorMaxScore({
        calculationMode: 'AVERAGE',
        criterionMaxScores: [4, 4, 5],
      }),
    ).toBe(4.33);

    expect(
      calculateIndicatorMaxScore({
        calculationMode: 'SUM',
        criterionMaxScores: [],
      }),
    ).toBe(0);
  });

  it('reports the criteria that have no indicator', () => {
    const criteria = makeCriteria(4);
    const unmapped = findUnmappedCriteria({
      criteria,
      links: [
        { indicatorId: 'ind-1', criterionId: 'crit-1' },
        { indicatorId: 'ind-2', criterionId: 'crit-3' },
      ],
    });

    expect(unmapped.map((c) => c.id)).toEqual(['crit-2', 'crit-4']);
  });

  it('considers a mapping complete only when every criterion and indicator is linked', () => {
    const criteria = makeCriteria(3);
    const indicators = [{ id: 'ind-1' }, { id: 'ind-2' }];

    expect(
      isIndicatorMappingComplete({
        criteria,
        indicators,
        links: [
          { indicatorId: 'ind-1', criterionId: 'crit-1' },
          { indicatorId: 'ind-1', criterionId: 'crit-2' },
          { indicatorId: 'ind-2', criterionId: 'crit-3' },
        ],
      }),
    ).toBe(true);

    // Un criterio sin indicador
    expect(
      isIndicatorMappingComplete({
        criteria,
        indicators,
        links: [
          { indicatorId: 'ind-1', criterionId: 'crit-1' },
          { indicatorId: 'ind-2', criterionId: 'crit-3' },
        ],
      }),
    ).toBe(false);

    // Un indicador sin criterios (p. ej. tras borrar criterios en HU-055)
    expect(
      isIndicatorMappingComplete({
        criteria: makeCriteria(2),
        indicators,
        links: [
          { indicatorId: 'ind-1', criterionId: 'crit-1' },
          { indicatorId: 'ind-1', criterionId: 'crit-2' },
        ],
      }),
    ).toBe(false);

    expect(
      isIndicatorMappingComplete({
        criteria: [],
        indicators: [],
        links: [],
      }),
    ).toBe(false);
  });

  it('rejects a criterion repeated in two groups', () => {
    expect(() =>
      planGroupedMapping({
        criteria: makeCriteria(3),
        groups: [{ criterionIds: ['crit-1', 'crit-2'] }, { criterionIds: ['crit-2', 'crit-3'] }],
      }),
    ).toThrow(InvalidIndicatorMappingError);
  });

  it('rejects an empty group', () => {
    expect(() =>
      planGroupedMapping({
        criteria: makeCriteria(3),
        groups: [{ criterionIds: ['crit-1'] }, { criterionIds: [] }],
      }),
    ).toThrow(InvalidIndicatorMappingError);
  });

  it('rejects more indicators than criteria', () => {
    expect(() =>
      planGroupedMapping({
        criteria: makeCriteria(2),
        groups: [
          { criterionIds: ['crit-1'] },
          { criterionIds: ['crit-2'] },
          { criterionIds: ['crit-1'] },
        ],
      }),
    ).toThrow(InvalidIndicatorMappingError);
  });

  it('rejects more than 30 indicators', () => {
    const criteria = makeCriteria(INDICATOR_LIMITS.maxIndicators + 1);

    expect(() => planOneToOneMapping(criteria)).toThrow(InvalidIndicatorMappingError);
    expect(() =>
      planGroupedMapping({
        criteria,
        groups: criteria.map((c) => ({ criterionIds: [c.id] })),
      }),
    ).toThrow(InvalidIndicatorMappingError);
  });

  it('rejects a criterion that does not belong to the instrument', () => {
    expect(() =>
      planGroupedMapping({
        criteria: makeCriteria(2),
        groups: [{ criterionIds: ['crit-1', 'crit-foreign'] }],
      }),
    ).toThrow(InvalidIndicatorMappingError);
  });

  it('keeps the id of an existing code and removes the surplus ones', () => {
    let seq = 0;
    const result = planIndicatorChanges({
      currentIndicators: [
        makeIndicator({ id: 'ind-1', code: 'ID01' }),
        makeIndicator({ id: 'ind-2', code: 'ID02' }),
        makeIndicator({ id: 'ind-3', code: 'ID03' }),
      ],
      currentLinks: [
        { indicatorId: 'ind-1', criterionId: 'crit-1' },
        { indicatorId: 'ind-2', criterionId: 'crit-2' },
        { indicatorId: 'ind-3', criterionId: 'crit-3' },
      ],
      planned: [
        { code: 'ID01', criterionIds: ['crit-1', 'crit-2'] },
        { code: 'ID02', criterionIds: ['crit-3'] },
      ],
      attributeId: 'attr-1',
      calculationMode: 'SUM',
      generateId: () => `new-${++seq}`,
    });

    expect(result.changed).toBe(true);
    expect(result.upserts).toEqual([
      { id: 'ind-1', code: 'ID01', attributeId: 'attr-1', calculationMode: 'SUM' },
      { id: 'ind-2', code: 'ID02', attributeId: 'attr-1', calculationMode: 'SUM' },
    ]);
    expect(result.deleteIds).toEqual(['ind-3']);
    expect(result.links).toEqual([
      { indicatorId: 'ind-1', criterionId: 'crit-1' },
      { indicatorId: 'ind-1', criterionId: 'crit-2' },
      { indicatorId: 'ind-2', criterionId: 'crit-3' },
    ]);
    expect(seq).toBe(0);
  });

  it('reports no change when the same mapping is saved twice', () => {
    const result = planIndicatorChanges({
      currentIndicators: [
        makeIndicator({
          id: 'ind-1',
          code: 'ID01',
          attributeId: 'attr-1',
          calculationMode: 'AVERAGE',
        }),
        makeIndicator({
          id: 'ind-2',
          code: 'ID02',
          attributeId: 'attr-1',
          calculationMode: 'AVERAGE',
        }),
      ],
      currentLinks: [
        { indicatorId: 'ind-1', criterionId: 'crit-1' },
        { indicatorId: 'ind-1', criterionId: 'crit-2' },
        { indicatorId: 'ind-2', criterionId: 'crit-3' },
      ],
      planned: [
        { code: 'ID01', criterionIds: ['crit-2', 'crit-1'] },
        { code: 'ID02', criterionIds: ['crit-3'] },
      ],
      attributeId: 'attr-1',
      calculationMode: 'AVERAGE',
      generateId: () => 'unused-id',
    });

    expect(result.changed).toBe(false);
    expect(result.deleteIds).toEqual([]);
  });
});
