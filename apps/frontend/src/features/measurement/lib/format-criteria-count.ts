import { INSTRUMENT_MAX_CRITERIA, type InstrumentTypeDto } from '@sigoa/shared';

export interface CriterionNoun {
  readonly singular: string;
  readonly plural: string;
  readonly article: string;
  readonly capitalizedSingular: string;
  readonly capitalizedPlural: string;
}

const NOUN_BY_TYPE: Record<InstrumentTypeDto, CriterionNoun> = {
  RUBRIC: {
    singular: 'criterio',
    plural: 'criterios',
    article: 'un',
    capitalizedSingular: 'Criterio',
    capitalizedPlural: 'Criterios',
  },
  CHECKLIST: {
    singular: 'ítem',
    plural: 'ítems',
    article: 'un',
    capitalizedSingular: 'Ítem',
    capitalizedPlural: 'Ítems',
  },
  OBSERVATION_GUIDE: {
    singular: 'aspecto',
    plural: 'aspectos',
    article: 'un',
    capitalizedSingular: 'Aspecto',
    capitalizedPlural: 'Aspectos',
  },
};

/**
 * Devuelve el sustantivo adecuado según el tipo de instrumento (criterio, ítem o aspecto)
 * para mantener rótulos coherentes en filas, botones y mensajes de estado.
 */
export function getCriterionNoun(type: InstrumentTypeDto): CriterionNoun {
  return NOUN_BY_TYPE[type];
}

const INTEGER_FORMATTER = new Intl.NumberFormat('es-PE');

/**
 * Formatea una cantidad con el sustantivo del tipo de instrumento («1 aspecto», «10 ítems»).
 */
export function formatCriterionQuantity(type: InstrumentTypeDto, count: number): string {
  const noun = getCriterionNoun(type);
  return `${INTEGER_FORMATTER.format(count)} ${count === 1 ? noun.singular : noun.plural}`;
}

/**
 * Formatea el conteo de criterios, ítems o aspectos registrados indicando explícitamente el tope
 * permitido («(máximo 30)») para no confundirlo con una lista paginada.
 */
export function formatCriteriaCount(
  type: InstrumentTypeDto,
  count: number,
  max: number = INSTRUMENT_MAX_CRITERIA,
): string {
  const noun = getCriterionNoun(type);
  const label = count === 1 ? `${noun.singular} registrado` : `${noun.plural} registrados`;
  const suffix = count >= max ? ' Alcanzaste el máximo.' : '';
  return `${count} ${label} (máximo ${max}).${suffix}`;
}
