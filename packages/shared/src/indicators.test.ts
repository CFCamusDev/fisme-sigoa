import { describe, expect, it } from 'vitest';
import {
  INDICATOR_ID_MAX_LENGTH,
  INDICATOR_MAX_COUNT,
  defineIndicatorsRequestSchema,
  defineIndicatorsResponseSchema,
} from './indicators.js';

describe('indicators shared schemas (HU-056, T-056-07)', () => {
  it('accepts a minimal ONE_TO_ONE request', () => {
    const parsed = defineIndicatorsRequestSchema.parse({
      mode: 'ONE_TO_ONE',
      attributeId: 'attr-1',
    });

    expect(parsed).toEqual({
      mode: 'ONE_TO_ONE',
      attributeId: 'attr-1',
    });
  });

  it('accepts a valid GROUPED request', () => {
    const parsed = defineIndicatorsRequestSchema.parse({
      mode: 'GROUPED',
      attributeId: 'attr-1',
      calculationMode: 'AVERAGE',
      indicators: [
        { criterionIds: ['crit-1', 'crit-2'] },
        { criterionIds: ['crit-3', 'crit-4'] },
        { criterionIds: ['crit-5'] },
      ],
    });

    expect(parsed.mode).toBe('GROUPED');
    if (parsed.mode === 'GROUPED') {
      expect(parsed.indicators).toHaveLength(3);
      expect(parsed.calculationMode).toBe('AVERAGE');
    }
  });

  it('rejects maxScore, code and unknown fields via strict schemas', () => {
    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'ONE_TO_ONE',
        attributeId: 'attr-1',
        extraField: true,
      }),
    ).toThrow();

    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: [{ criterionIds: ['crit-1'], code: 'ID01', maxScore: 10 }],
      }),
    ).toThrow();
  });

  it('rejects 0 and 31 indicators in GROUPED mode', () => {
    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: [],
      }),
    ).toThrow();

    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: Array.from({ length: INDICATOR_MAX_COUNT + 1 }, (_, i) => ({
          criterionIds: [`crit-${i + 1}`],
        })),
      }),
    ).toThrow();
  });

  it('rejects empty or repeated criterionIds', () => {
    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: [{ criterionIds: [] }],
      }),
    ).toThrow();

    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: [
          { criterionIds: ['crit-1', 'crit-2'] },
          { criterionIds: ['crit-2', 'crit-3'] },
        ],
      }),
    ).toThrow();
  });

  it('rejects oversized identifiers', () => {
    const oversizedId = 'a'.repeat(INDICATOR_ID_MAX_LENGTH + 1);

    expect(() =>
      defineIndicatorsRequestSchema.parse({
        mode: 'ONE_TO_ONE',
        attributeId: oversizedId,
      }),
    ).toThrow();
  });

  it('validates defineIndicatorsResponseSchema including nullable attributeId', () => {
    const parsed = defineIndicatorsResponseSchema.parse({
      mapping: {
        attributeId: null,
        indicators: [],
        unmappedCriterionIds: ['crit-1'],
        complete: false,
        availableAttributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Atributo 1' }],
      },
      changed: false,
    });

    expect(parsed.mapping.attributeId).toBeNull();
    expect(parsed.mapping.complete).toBe(false);
  });
});
