import { describe, expect, it } from 'vitest';
import {
  attributesBelowTargetQuerySchema,
  attributesBelowTargetResponseSchema,
  attributeResultsQuerySchema,
  attributeResultsResponseSchema,
  improvementActionPrefillSearchSchema,
  recalculateAttributeResultsRequestSchema,
} from './attribute-results.js';

const snapshot = {
  schemaVersion: 1,
  weights: { direct: 70, indirect: 30, source: 'PARAMETERS' },
  target: { value: 70, source: 'META_AG' },
  thresholds: [14],
  inputs: { directAchieved: 80, directEvaluated: 100, indirectAchieved: 6, indirectAnswered: 10 },
  measurementsConsidered: 2,
  surveysConsidered: 1,
  pendingMeasurements: 0,
};

const row = {
  attributeId: 'ag-1',
  attributeCode: 'AG-C01',
  attributeName: 'Atributo 1',
  directAchievement: 80,
  indirectAchievement: 60,
  combinedAchievement: 74,
  target: 70,
  meetsTarget: true,
  incomplete: false,
  parametersSnapshot: snapshot,
};

const response = {
  semesterCode: '2026-I',
  version: 1,
  closed: false,
  calculatedAt: '2026-12-08T10:00:00.000Z',
  calculatedBy: 'actor-1',
  results: [row],
};

describe('attribute results contracts (HU-061, T-061-08)', () => {
  it('rejects a semester that does not follow the code format', () => {
    expect(attributeResultsQuerySchema.safeParse({ semester: '2026-III' }).success).toBe(false);
    expect(attributeResultsQuerySchema.safeParse({}).success).toBe(false);
    expect(attributeResultsQuerySchema.safeParse({ semester: '2026-I' }).success).toBe(true);
  });

  it('rejects unknown fields and a negative, fractional or oversized baseVersion', () => {
    const base = { semester: '2026-I', baseVersion: 1 };

    expect(recalculateAttributeResultsRequestSchema.safeParse(base).success).toBe(true);
    expect(recalculateAttributeResultsRequestSchema.safeParse({ ...base, extra: 1 }).success).toBe(
      false,
    );
    for (const baseVersion of [-1, 1.5, 1_000_001, '1']) {
      expect(
        recalculateAttributeResultsRequestSchema.safeParse({ ...base, baseVersion }).success,
      ).toBe(false);
    }
    expect(recalculateAttributeResultsRequestSchema.safeParse({ semester: '2026-I' }).success).toBe(
      false,
    );
  });

  it('accepts null direct or indirect achievement', () => {
    const parsed = attributeResultsResponseSchema.safeParse({
      ...response,
      results: [
        { ...row, indirectAchievement: null, combinedAchievement: 80, incomplete: true },
        { ...row, directAchievement: null, combinedAchievement: 60, incomplete: true },
      ],
    });

    expect(parsed.success).toBe(true);
  });

  it('accepts the empty result of a semester without measurements', () => {
    expect(
      attributeResultsResponseSchema.safeParse({
        semesterCode: '2026-I',
        version: 0,
        closed: false,
        calculatedAt: null,
        calculatedBy: null,
        results: [],
      }).success,
    ).toBe(true);
  });

  it('rejects percentages above 100 and unknown fields', () => {
    expect(
      attributeResultsResponseSchema.safeParse({
        ...response,
        results: [{ ...row, combinedAchievement: 100.01 }],
      }).success,
    ).toBe(false);
    expect(attributeResultsResponseSchema.safeParse({ ...response, extra: true }).success).toBe(
      false,
    );
    expect(
      attributeResultsResponseSchema.safeParse({
        ...response,
        results: [{ ...row, parametersSnapshot: { ...snapshot, extra: 1 } }],
      }).success,
    ).toBe(false);
  });

  it('rejects more rows than the limit', () => {
    expect(
      attributeResultsResponseSchema.safeParse({
        ...response,
        results: Array.from({ length: 51 }, () => row),
      }).success,
    ).toBe(false);
  });
});

const belowTargetItem = {
  attributeResultId: 'row-1',
  attributeId: 'ag-1',
  attributeCode: 'AG-C01',
  attributeName: 'Atributo 1',
  combinedAchievement: 65,
  target: 70,
  shortfall: 5,
  incomplete: false,
};

describe('attributes below target schemas (HU-062)', () => {
  it('accepts a valid query and rejects unknown, missing or malformed semesters', () => {
    expect(attributesBelowTargetQuerySchema.safeParse({ semester: '2026-I' }).success).toBe(true);
    expect(attributesBelowTargetQuerySchema.safeParse({}).success).toBe(false);
    expect(attributesBelowTargetQuerySchema.safeParse({ semester: '2026' }).success).toBe(false);
    expect(
      attributesBelowTargetQuerySchema.safeParse({ semester: '2026-I', page: 1 }).success,
    ).toBe(false);
  });

  it('accepts a response with items and an empty one with version 0', () => {
    const base = { semesterCode: '2026-I', version: 1, closed: false };
    expect(
      attributesBelowTargetResponseSchema.safeParse({ ...base, items: [belowTargetItem] }).success,
    ).toBe(true);
    expect(
      attributesBelowTargetResponseSchema.safeParse({ ...base, version: 0, items: [] }).success,
    ).toBe(true);
  });

  it('rejects out of range values, unknown fields and too many items', () => {
    const base = { semesterCode: '2026-I', version: 1, closed: false };
    expect(
      attributesBelowTargetResponseSchema.safeParse({
        ...base,
        items: [{ ...belowTargetItem, shortfall: 101 }],
      }).success,
    ).toBe(false);
    expect(
      attributesBelowTargetResponseSchema.safeParse({
        ...base,
        items: [{ ...belowTargetItem, extra: true }],
      }).success,
    ).toBe(false);
    expect(
      attributesBelowTargetResponseSchema.safeParse({
        ...base,
        items: Array.from({ length: 51 }, () => belowTargetItem),
      }).success,
    ).toBe(false);
  });

  it('accepts the prefill search of an improvement action', () => {
    const search = { attributeResultId: 'row-1', attributeId: 'ag-1', semester: '2026-I' };
    expect(improvementActionPrefillSearchSchema.safeParse(search).success).toBe(true);
    expect(
      improvementActionPrefillSearchSchema.safeParse({ ...search, semester: 'x' }).success,
    ).toBe(false);
    expect(improvementActionPrefillSearchSchema.safeParse({ ...search, extra: 1 }).success).toBe(
      false,
    );
    expect(
      improvementActionPrefillSearchSchema.safeParse({ attributeId: 'ag-1', semester: '2026-I' })
        .success,
    ).toBe(false);
  });
});
