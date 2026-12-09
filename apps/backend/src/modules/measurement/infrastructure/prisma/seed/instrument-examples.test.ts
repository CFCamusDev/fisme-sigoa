import { describe, expect, it } from 'vitest';
import {
  calculateInstrumentMaxScore,
  validateInstrumentCriteria,
} from '../../../domain/policies/instrument-scoring.js';
import { INSTRUMENT_EXAMPLES } from './instrument-examples.js';

describe('INSTRUMENT_EXAMPLES (HU-055, INC-2)', () => {
  it('defines the four examples with their calculated maximum scores', () => {
    expect(INSTRUMENT_EXAMPLES.map((example) => example.exampleCode)).toEqual([
      'INS-RUBRIC-TESIS2',
      'INS-OBS-TESIS2',
      'INS-CHECK-TESIS2',
      'INS-RUBRIC-GPTI',
    ]);

    const scoresByCode = Object.fromEntries(
      INSTRUMENT_EXAMPLES.map((example) => [
        example.exampleCode,
        calculateInstrumentMaxScore(example.criteria),
      ]),
    );

    expect(scoresByCode).toEqual({
      'INS-RUBRIC-TESIS2': 20,
      'INS-OBS-TESIS2': 0,
      'INS-CHECK-TESIS2': 20,
      'INS-RUBRIC-GPTI': 20,
    });
  });

  it('passes the domain validation of its own type', () => {
    for (const example of INSTRUMENT_EXAMPLES) {
      expect(() => validateInstrumentCriteria(example.type, example.criteria)).not.toThrow();
    }
  });
});
