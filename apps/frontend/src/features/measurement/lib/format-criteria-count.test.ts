import { describe, expect, it } from 'vitest';
import {
  formatCriteriaCount,
  formatCriterionQuantity,
  getCriterionNoun,
} from './format-criteria-count';

describe('formatCriteriaCount (HU-096, T-096-59, T-096-63)', () => {
  it('returns singular, plural, article and capitalized nouns for each instrument type', () => {
    expect(getCriterionNoun('RUBRIC')).toEqual({
      singular: 'criterio',
      plural: 'criterios',
      article: 'un',
      capitalizedSingular: 'Criterio',
      capitalizedPlural: 'Criterios',
    });
    expect(getCriterionNoun('CHECKLIST')).toEqual({
      singular: 'ítem',
      plural: 'ítems',
      article: 'un',
      capitalizedSingular: 'Ítem',
      capitalizedPlural: 'Ítems',
    });
    expect(getCriterionNoun('OBSERVATION_GUIDE')).toEqual({
      singular: 'aspecto',
      plural: 'aspectos',
      article: 'un',
      capitalizedSingular: 'Aspecto',
      capitalizedPlural: 'Aspectos',
    });
  });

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

  it('formats the quantity with the noun of each type', () => {
    expect(formatCriterionQuantity('RUBRIC', 5)).toBe('5 criterios');
    expect(formatCriterionQuantity('CHECKLIST', 10)).toBe('10 ítems');
    expect(formatCriterionQuantity('OBSERVATION_GUIDE', 10)).toBe('10 aspectos');
  });

  it('uses the singular for one', () => {
    expect(formatCriterionQuantity('RUBRIC', 1)).toBe('1 criterio');
    expect(formatCriterionQuantity('CHECKLIST', 1)).toBe('1 ítem');
    expect(formatCriterionQuantity('OBSERVATION_GUIDE', 1)).toBe('1 aspecto');
  });
});
