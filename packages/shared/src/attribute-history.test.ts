import { describe, expect, it } from 'vitest';
import {
  ATTRIBUTE_HISTORY_MAX_POINTS,
  attributeHistoryParamsSchema,
  attributeHistoryQuerySchema,
  attributeHistoryResponseSchema,
} from './attribute-results.js';

const point = {
  semesterCode: '2026-I',
  version: 1,
  directAchievement: 80,
  indirectAchievement: 60,
  combinedAchievement: 74,
  target: 70,
  meetsTarget: true,
  incomplete: false,
};

const response = {
  attributeId: 'ag-1',
  attributeCode: 'AG-C01',
  attributeName: 'Atributo 1',
  points: [point],
};

describe('attribute history schemas', () => {
  it('accepts a series and a series without points', () => {
    expect(attributeHistoryResponseSchema.safeParse(response).success).toBe(true);
    expect(attributeHistoryResponseSchema.safeParse({ ...response, points: [] }).success).toBe(
      true,
    );
  });

  it('accepts a point without direct or indirect measurement', () => {
    const incomplete = { ...point, directAchievement: null, indirectAchievement: null };
    expect(
      attributeHistoryResponseSchema.safeParse({ ...response, points: [incomplete] }).success,
    ).toBe(true);
  });

  it('rejects out of range percentages, unknown fields and too many points', () => {
    const parse = (points: unknown[]) =>
      attributeHistoryResponseSchema.safeParse({ ...response, points }).success;
    expect(parse([{ ...point, combinedAchievement: 101 }])).toBe(false);
    expect(parse([{ ...point, target: -1 }])).toBe(false);
    expect(parse([{ ...point, extra: true }])).toBe(false);
    expect(parse([{ ...point, semesterCode: 'x' }])).toBe(false);
    expect(parse(Array.from({ length: ATTRIBUTE_HISTORY_MAX_POINTS + 1 }, () => point))).toBe(
      false,
    );
    expect(attributeHistoryResponseSchema.safeParse({ ...response, extra: 1 }).success).toBe(false);
  });

  it('validates the attribute identifier of the route', () => {
    expect(attributeHistoryParamsSchema.safeParse({ attributeId: 'ag-1' }).success).toBe(true);
    expect(attributeHistoryParamsSchema.safeParse({ attributeId: '' }).success).toBe(false);
    expect(attributeHistoryParamsSchema.safeParse({ attributeId: 'a'.repeat(65) }).success).toBe(
      false,
    );
    expect(attributeHistoryParamsSchema.safeParse({ attributeId: 'ag-1', x: 1 }).success).toBe(
      false,
    );
  });

  it('rejects unknown query parameters', () => {
    expect(attributeHistoryQuerySchema.safeParse({}).success).toBe(true);
    expect(attributeHistoryQuerySchema.safeParse({ semester: '2026-I' }).success).toBe(false);
  });
});
