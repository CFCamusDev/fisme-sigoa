import { describe, expect, it } from 'vitest';
import {
  findAttributesWithInvalidWeights,
  resolveItemDefaults,
  sumWeights,
  type PlanAssessmentDefaults,
} from './plan-assessment-weights.js';

const SEMESTER_DEFAULTS: PlanAssessmentDefaults = {
  directWeight: 70,
  indirectWeight: 30,
  target: 70,
};

describe('plan-assessment-weights', () => {
  it('defaults the target and the weights from the semester parameters', () => {
    const direct = resolveItemDefaults(SEMESTER_DEFAULTS, {
      measurementType: 'DIRECT',
    });
    const indirect = resolveItemDefaults(SEMESTER_DEFAULTS, {
      measurementType: 'INDIRECT',
      weight: null,
      target: null,
    });
    const custom = resolveItemDefaults(SEMESTER_DEFAULTS, {
      measurementType: 'DIRECT',
      weight: 60,
      target: 80,
    });

    expect(direct).toEqual({ measurementType: 'DIRECT', weight: 70, target: 70 });
    expect(indirect).toEqual({ measurementType: 'INDIRECT', weight: 30, target: 70 });
    expect(custom).toEqual({ measurementType: 'DIRECT', weight: 60, target: 80 });
  });

  it('sums the weights per attribute', () => {
    expect(sumWeights([{ weight: 70 }, { weight: 30 }])).toBe(100);
    expect(sumWeights([{ weight: 60 }])).toBe(60);
    expect(sumWeights([])).toBe(0);
  });

  it('reports every attribute whose weights do not add up to 100', () => {
    const issues = findAttributesWithInvalidWeights(
      ['ag-1', 'ag-2'],
      [
        { attributeId: 'ag-1', measurementType: 'DIRECT', weight: 60, target: 70 },
        { attributeId: 'ag-1', measurementType: 'INDIRECT', weight: 30, target: 70 },
        { attributeId: 'ag-2', measurementType: 'DIRECT', weight: 80, target: 70 },
        { attributeId: 'ag-2', measurementType: 'INDIRECT', weight: 30, target: 70 },
      ],
    );

    expect(issues).toEqual([
      { attributeId: 'ag-1', weightSum: 90, missingTypes: [], missingTarget: false },
      { attributeId: 'ag-2', weightSum: 110, missingTypes: [], missingTarget: false },
    ]);
  });

  it('reports attributes without both rows or without target', () => {
    const issues = findAttributesWithInvalidWeights(
      ['ag-1', 'ag-2', 'ag-3'],
      [
        { attributeId: 'ag-1', measurementType: 'DIRECT', weight: 100, target: 70 },
        { attributeId: 'ag-2', measurementType: 'DIRECT', weight: 70, target: null },
        { attributeId: 'ag-2', measurementType: 'INDIRECT', weight: 30, target: 70 },
      ],
    );

    expect(issues).toEqual([
      {
        attributeId: 'ag-1',
        weightSum: 100,
        missingTypes: ['INDIRECT'],
        missingTarget: false,
      },
      {
        attributeId: 'ag-2',
        weightSum: 100,
        missingTypes: [],
        missingTarget: true,
      },
      {
        attributeId: 'ag-3',
        weightSum: 0,
        missingTypes: ['DIRECT', 'INDIRECT'],
        missingTarget: false,
      },
    ]);
  });

  it('accepts exactly one hundred', () => {
    const issues = findAttributesWithInvalidWeights(
      ['ag-1'],
      [
        { attributeId: 'ag-1', measurementType: 'DIRECT', weight: 70, target: 70 },
        { attributeId: 'ag-1', measurementType: 'INDIRECT', weight: 30, target: 75 },
      ],
    );

    expect(issues).toEqual([]);
  });
});
