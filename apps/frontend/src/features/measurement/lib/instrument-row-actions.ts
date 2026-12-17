/**
 * Botones de la fila de la tabla de instrumentos del curso.
 * Los usa la pantalla real y la vista de ejemplo del recorrido guiado (HU-095, T-095-37), de modo
 * que sus textos no se desincronizan.
 */
export const INSTRUMENT_ROW_ACTIONS = [
  { key: 'measure', label: 'Registrar medición' },
  { key: 'open', label: 'Abrir' },
] as const;

export type InstrumentRowActionKey = (typeof INSTRUMENT_ROW_ACTIONS)[number]['key'];

export function instrumentRowActionLabel(key: InstrumentRowActionKey): string {
  return INSTRUMENT_ROW_ACTIONS.find((item) => item.key === key)?.label ?? key;
}
