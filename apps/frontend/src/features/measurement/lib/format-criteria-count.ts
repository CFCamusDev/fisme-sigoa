import { INSTRUMENT_MAX_CRITERIA, type InstrumentTypeDto } from '@sigoa/shared';

const NOUN_BY_TYPE: Record<
  InstrumentTypeDto,
  { readonly singular: string; readonly plural: string }
> = {
  RUBRIC: { singular: 'criterio registrado', plural: 'criterios registrados' },
  CHECKLIST: { singular: 'ítem registrado', plural: 'ítems registrados' },
  OBSERVATION_GUIDE: { singular: 'aspecto registrado', plural: 'aspectos registrados' },
};

/**
 * Formatea el conteo de criterios, ítems o aspectos registrados indicando explícitamente el tope
 * permitido («(máximo 30)») para no confundirlo con una lista paginada.
 */
export function formatCriteriaCount(
  type: InstrumentTypeDto,
  count: number,
  max: number = INSTRUMENT_MAX_CRITERIA,
): string {
  const noun = count === 1 ? NOUN_BY_TYPE[type].singular : NOUN_BY_TYPE[type].plural;
  const suffix = count >= max ? ' Alcanzaste el máximo.' : '';
  return `${count} ${noun} (máximo ${max}).${suffix}`;
}
