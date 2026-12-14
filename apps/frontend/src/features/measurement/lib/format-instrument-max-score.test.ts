import { describe, expect, it } from 'vitest';
import { formatInstrumentMaxScore } from './format-instrument-max-score';

describe('formatInstrumentMaxScore (HU-096, T-096-38)', () => {
  it('returns Sin puntaje (guía cualitativa) for an observation guide with 0', () => {
    expect(formatInstrumentMaxScore('OBSERVATION_GUIDE', 0)).toBe('Sin puntaje (guía cualitativa)');
  });

  it('returns Sin puntaje for other types with 0', () => {
    expect(formatInstrumentMaxScore('RUBRIC', 0)).toBe('Sin puntaje');
    expect(formatInstrumentMaxScore('CHECKLIST', 0)).toBe('Sin puntaje');
  });

  it('formats a positive score with es-PE', () => {
    expect(formatInstrumentMaxScore('RUBRIC', 20)).toBe('20');
    expect(formatInstrumentMaxScore('OBSERVATION_GUIDE', 1200)).toBe('1,200');
  });
});
