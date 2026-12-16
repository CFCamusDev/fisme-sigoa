import { describe, expect, it } from 'vitest';
import { formatCriteriaCount } from './format-criteria-count';

describe('formatCriteriaCount (HU-096, T-096-59)', () => {
  it('formats singular, plural and maximum reached for each instrument type', () => {
    expect(formatCriteriaCount('RUBRIC', 1)).toBe('1 criterio registrado (máximo 30).');
    expect(formatCriteriaCount('RUBRIC', 10)).toBe('10 criterios registrados (máximo 30).');
    expect(formatCriteriaCount('RUBRIC', 30)).toBe(
      '30 criterios registrados (máximo 30). Alcanzaste el máximo.',
    );

    expect(formatCriteriaCount('CHECKLIST', 1)).toBe('1 ítem registrado (máximo 30).');
    expect(formatCriteriaCount('CHECKLIST', 10)).toBe('10 ítems registrados (máximo 30).');
    expect(formatCriteriaCount('CHECKLIST', 30)).toBe(
      '30 ítems registrados (máximo 30). Alcanzaste el máximo.',
    );

    expect(formatCriteriaCount('OBSERVATION_GUIDE', 1)).toBe('1 aspecto registrado (máximo 30).');
    expect(formatCriteriaCount('OBSERVATION_GUIDE', 10)).toBe(
      '10 aspectos registrados (máximo 30).',
    );
    expect(formatCriteriaCount('OBSERVATION_GUIDE', 30)).toBe(
      '30 aspectos registrados (máximo 30). Alcanzaste el máximo.',
    );
  });
});
