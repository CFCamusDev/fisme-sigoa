import { describe, expect, it } from 'vitest';
import { InvalidMeasurementScoringError } from '../errors/measurement-errors.js';
import {
  calculateIndicatorResults,
  deriveRecordStatus,
  isRecordComplete,
  normalizeToTwenty,
  type MeasurementCriterionInput,
  type MeasurementIndicatorInput,
} from './measurement-scoring.js';

function makeCriterion(id: string, maxScore: number): MeasurementCriterionInput {
  return {
    id,
    levels: [{ score: 0 }, { score: maxScore }],
  };
}

describe('measurement-scoring', () => {
  describe('normalizeToTwenty', () => {
    it('normalizes exact vigesimal scores and rounds half-up at two decimals', () => {
      expect(normalizeToTwenty(14, 20)).toBe(14);
      expect(normalizeToTwenty(1399, 2000)).toBe(13.99);
      expect(normalizeToTwenty(13995, 20000)).toBe(14);
      expect(normalizeToTwenty(28, 40)).toBe(14);
      expect(normalizeToTwenty(0, 20)).toBe(0);
      expect(normalizeToTwenty(40, 40)).toBe(20);
    });

    it('rejects negative or non-integer sums and non-positive maxSum', () => {
      expect(() => normalizeToTwenty(-1, 20)).toThrow(InvalidMeasurementScoringError);
      expect(() => normalizeToTwenty(10.5, 20)).toThrow(InvalidMeasurementScoringError);
      expect(() => normalizeToTwenty(10, 0)).toThrow(InvalidMeasurementScoringError);
      expect(() => normalizeToTwenty(10, -5)).toThrow(InvalidMeasurementScoringError);
      expect(() => normalizeToTwenty(10, 20.5)).toThrow(InvalidMeasurementScoringError);
    });
  });

  describe('calculateIndicatorResults', () => {
    it('normalizes to twenty and marks achieved at the threshold', () => {
      const criteria = [makeCriterion('crit-1', 20)];
      const indicators: MeasurementIndicatorInput[] = [
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          calculationMode: 'SUM',
          criterionIds: ['crit-1'],
        },
      ];

      const atThreshold = calculateIndicatorResults({
        indicators,
        criteria,
        scoresByCriterionId: { 'crit-1': 14 },
        threshold: 14,
      });
      expect(atThreshold).toEqual([
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          rawScore: 14,
          maxScore: 20,
          normalizedScore: 14,
          achieved: true,
        },
      ]);

      const belowThreshold = calculateIndicatorResults({
        indicators,
        criteria: [makeCriterion('crit-1', 2000)],
        scoresByCriterionId: { 'crit-1': 1399 },
        threshold: 14,
      });
      expect(belowThreshold[0]).toMatchObject({
        normalizedScore: 13.99,
        achieved: false,
      });

      const roundedToThreshold = calculateIndicatorResults({
        indicators,
        criteria: [makeCriterion('crit-1', 20000)],
        scoresByCriterionId: { 'crit-1': 13995 },
        threshold: 14,
      });
      expect(roundedToThreshold[0]).toMatchObject({
        normalizedScore: 14,
        achieved: true,
      });
    });

    it('supports SUM vs AVERAGE calculation modes across multiple criteria and 0-40 scale', () => {
      const criteria = [makeCriterion('c1', 20), makeCriterion('c2', 20)];
      const indicators: MeasurementIndicatorInput[] = [
        {
          indicatorId: 'ind-sum',
          code: 'ID01',
          attributeId: 'ag-1',
          calculationMode: 'SUM',
          criterionIds: ['c1', 'c2'],
        },
        {
          indicatorId: 'ind-avg',
          code: 'ID02',
          attributeId: 'ag-1',
          calculationMode: 'AVERAGE',
          criterionIds: ['c1', 'c2'],
        },
      ];

      const results = calculateIndicatorResults({
        indicators,
        criteria,
        scoresByCriterionId: new Map([
          ['c1', 15],
          ['c2', 13],
        ]),
        threshold: 14,
      });

      expect(results[0]).toEqual({
        indicatorId: 'ind-sum',
        code: 'ID01',
        attributeId: 'ag-1',
        rawScore: 28,
        maxScore: 40,
        normalizedScore: 14,
        achieved: true,
      });

      expect(results[1]).toEqual({
        indicatorId: 'ind-avg',
        code: 'ID02',
        attributeId: 'ag-1',
        rawScore: 14,
        maxScore: 20,
        normalizedScore: 14,
        achieved: true,
      });
    });

    it('returns null scores and achieved when an indicator is incomplete', () => {
      const criteria = [makeCriterion('c1', 10), makeCriterion('c2', 10)];
      const indicators: MeasurementIndicatorInput[] = [
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          calculationMode: 'SUM',
          criterionIds: ['c1', 'c2'],
        },
      ];

      const results = calculateIndicatorResults({
        indicators,
        criteria,
        scoresByCriterionId: { c1: 8 },
        threshold: 14,
      });

      expect(results).toEqual([
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          rawScore: null,
          maxScore: 20,
          normalizedScore: null,
          achieved: null,
        },
      ]);
    });

    it('handles boundary thresholds 0 and 20 and rejects invalid inputs', () => {
      const criteria = [makeCriterion('c1', 20)];
      const indicators: MeasurementIndicatorInput[] = [
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          calculationMode: 'SUM',
          criterionIds: ['c1'],
        },
      ];

      expect(
        calculateIndicatorResults({
          indicators,
          criteria,
          scoresByCriterionId: { c1: 0 },
          threshold: 0,
        })[0]?.achieved,
      ).toBe(true);

      expect(
        calculateIndicatorResults({
          indicators,
          criteria,
          scoresByCriterionId: { c1: 20 },
          threshold: 20,
        })[0]?.achieved,
      ).toBe(true);

      expect(() =>
        calculateIndicatorResults({
          indicators,
          criteria: [makeCriterion('c1', 0)],
          scoresByCriterionId: { c1: 0 },
          threshold: 14,
        }),
      ).toThrow(InvalidMeasurementScoringError);

      expect(() =>
        calculateIndicatorResults({
          indicators,
          criteria,
          scoresByCriterionId: { c1: -1 },
          threshold: 14,
        }),
      ).toThrow(InvalidMeasurementScoringError);

      expect(() =>
        calculateIndicatorResults({
          indicators,
          criteria,
          scoresByCriterionId: { c1: 10 },
          threshold: 21,
        }),
      ).toThrow(InvalidMeasurementScoringError);

      expect(() =>
        calculateIndicatorResults({
          indicators,
          criteria,
          scoresByCriterionId: { c1: 10 },
          threshold: -0.5,
        }),
      ).toThrow(InvalidMeasurementScoringError);
    });
  });

  describe('isRecordComplete and deriveRecordStatus', () => {
    it('derives EVALUATED only when all required criteria have valid scores', () => {
      expect(isRecordComplete([], {})).toBe(false);
      expect(deriveRecordStatus(['c1', 'c2'], { c1: 10 })).toBe('PENDING');
      expect(deriveRecordStatus(['c1', 'c2'], { c1: 10, c2: 0 })).toBe('EVALUATED');
      expect(() => isRecordComplete(['c1'], { c1: -2 })).toThrow(InvalidMeasurementScoringError);
    });
  });
});
