import { describe, expect, it } from 'vitest';
import { InvalidInstrumentCriteriaError } from '../errors/instrument-errors.js';
import {
  calculateInstrumentMaxScore,
  INSTRUMENT_LIMITS,
  validateInstrumentCriteria,
  type InstrumentCriterionValidationInput,
} from './instrument-scoring.js';

function makeRubricLevels(scores: readonly number[]) {
  return scores.map((score, index) => ({
    label: `Nivel ${index + 1}`,
    descriptor: `Descriptor del nivel ${index + 1}`,
    score,
  }));
}

function makeChecklistCriterion(yesScore = 2, noScore = 0): InstrumentCriterionValidationInput {
  return {
    description: 'Criterio de lista de cotejo',
    levels: [
      { label: 'Sí', descriptor: '', score: yesScore },
      { label: 'No', descriptor: '', score: noScore },
    ],
  };
}

function makeObservationCriterion(yesScore = 0, noScore = 0): InstrumentCriterionValidationInput {
  return {
    description: 'Aspecto observado en la sustentación',
    levels: [
      { label: 'Sí', descriptor: '', score: yesScore },
      { label: 'No', descriptor: '', score: noScore },
    ],
  };
}

describe('calculateInstrumentMaxScore (HU-055, CA1, CA3)', () => {
  it('calculates 20 as the maximum of a five-criteria rubric with levels 4 to 0', () => {
    const criteria = Array.from({ length: 5 }, (_, index) => ({
      description: `Criterio ${index + 1}`,
      levels: makeRubricLevels([4, 3, 2, 1, 0]),
    }));

    expect(calculateInstrumentMaxScore(criteria)).toBe(20);
  });

  it('calculates 20 for a ten-item checklist with yes 2 and no 0', () => {
    const criteria = Array.from({ length: 10 }, () => makeChecklistCriterion(2, 0));

    expect(calculateInstrumentMaxScore(criteria)).toBe(20);
  });

  it('calculates 20 for the four-criteria rubric with levels 5 to 2', () => {
    const criteria = Array.from({ length: 4 }, (_, index) => ({
      description: `Criterio ${index + 1}`,
      levels: makeRubricLevels([5, 4, 3, 2]),
    }));

    expect(calculateInstrumentMaxScore(criteria)).toBe(20);
  });

  it('calculates 0 for an observation guide', () => {
    const criteria = Array.from({ length: 10 }, () => makeObservationCriterion(0, 0));

    expect(calculateInstrumentMaxScore(criteria)).toBe(0);
  });

  it('uses the highest level of each criterion even when the levels are unordered', () => {
    const criteria = [
      { levels: [{ score: 1 }, { score: 5 }, { score: 2 }] },
      { levels: [{ score: 0 }, { score: 4 }, { score: 3 }] },
    ];

    expect(calculateInstrumentMaxScore(criteria)).toBe(9);
  });

  it('returns 0 for an instrument without criteria', () => {
    expect(calculateInstrumentMaxScore([])).toBe(0);
  });
});

describe('validateInstrumentCriteria (HU-055, RF-055, D3)', () => {
  it('rejects a rubric criterion with fewer than two levels', () => {
    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        { description: 'Criterio 1', levels: makeRubricLevels([4]) },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects more than ten levels', () => {
    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        {
          description: 'Criterio 1',
          levels: makeRubricLevels([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]),
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects repeated labels in a criterion', () => {
    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        {
          description: 'Criterio 1',
          levels: [
            { label: 'Excelente', descriptor: 'Descriptor A', score: 4 },
            { label: 'excelente', descriptor: 'Descriptor B', score: 3 },
          ],
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects a rubric level without descriptor', () => {
    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        {
          description: 'Criterio 1',
          levels: [
            { label: 'Excelente', descriptor: 'Descriptor válido', score: 4 },
            { label: 'Bueno', descriptor: '   ', score: 3 },
          ],
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('requires exactly yes and no in a checklist', () => {
    expect(() =>
      validateInstrumentCriteria('CHECKLIST', [
        {
          description: 'Ítem 1',
          levels: [
            { label: 'Cumple', descriptor: '', score: 2 },
            { label: 'No cumple', descriptor: '', score: 0 },
          ],
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);

    expect(() =>
      validateInstrumentCriteria('CHECKLIST', [
        {
          description: 'Ítem 1',
          levels: [{ label: 'Sí', descriptor: '', score: 2 }],
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects a checklist item whose yes is not greater than no zero', () => {
    expect(() => validateInstrumentCriteria('CHECKLIST', [makeChecklistCriterion(0, 0)])).toThrow(
      InvalidInstrumentCriteriaError,
    );

    expect(() => validateInstrumentCriteria('CHECKLIST', [makeChecklistCriterion(2, 1)])).toThrow(
      InvalidInstrumentCriteriaError,
    );
  });

  it('requires zero points in every level of an observation guide', () => {
    expect(() =>
      validateInstrumentCriteria('OBSERVATION_GUIDE', [makeObservationCriterion(1, 0)]),
    ).toThrow(InvalidInstrumentCriteriaError);

    expect(() =>
      validateInstrumentCriteria('OBSERVATION_GUIDE', [makeObservationCriterion(0, 2)]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects more than thirty criteria', () => {
    const criteria = Array.from({ length: INSTRUMENT_LIMITS.maxCriteria + 1 }, () =>
      makeChecklistCriterion(2, 0),
    );

    expect(() => validateInstrumentCriteria('CHECKLIST', criteria)).toThrow(
      InvalidInstrumentCriteriaError,
    );
    expect(() => validateInstrumentCriteria('CHECKLIST', [])).toThrow(
      InvalidInstrumentCriteriaError,
    );
  });

  it('rejects scores outside 0 to 100', () => {
    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        { description: 'Criterio 1', levels: makeRubricLevels([-1, 4]) },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);

    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        { description: 'Criterio 1', levels: makeRubricLevels([101, 4]) },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects empty or over-long texts', () => {
    expect(() =>
      validateInstrumentCriteria('CHECKLIST', [
        {
          description: '   ',
          levels: makeChecklistCriterion(2, 0).levels,
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);

    expect(() =>
      validateInstrumentCriteria('CHECKLIST', [
        {
          description: 'a'.repeat(INSTRUMENT_LIMITS.criterionDescriptionMaxLength + 1),
          levels: makeChecklistCriterion(2, 0).levels,
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);

    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        {
          description: 'Criterio válido',
          levels: [
            {
              label: 'a'.repeat(INSTRUMENT_LIMITS.levelLabelMaxLength + 1),
              descriptor: 'Descriptor válido',
              score: 4,
            },
            { label: 'Bueno', descriptor: 'Descriptor válido', score: 3 },
          ],
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);

    expect(() =>
      validateInstrumentCriteria('RUBRIC', [
        {
          description: 'Criterio válido',
          levels: [
            {
              label: 'Excelente',
              descriptor: 'a'.repeat(INSTRUMENT_LIMITS.levelDescriptorMaxLength + 1),
              score: 4,
            },
            { label: 'Bueno', descriptor: 'Descriptor válido', score: 3 },
          ],
        },
      ]),
    ).toThrow(InvalidInstrumentCriteriaError);
  });
});
