/**
 * Columnas de la tabla de resultados por Atributo del Graduado.
 * Los usa la pantalla real y la vista de ejemplo del recorrido guiado (HU-095, T-095-37), de modo
 * que sus textos no se desincronizan.
 */
export const RESULT_COLUMNS = [
  { key: 'attribute', label: 'Atributo del Graduado' },
  { key: 'direct', label: 'Logro directo' },
  { key: 'indirect', label: 'Logro indirecto' },
  { key: 'combined', label: 'Logro combinado' },
  { key: 'goal', label: 'Meta' },
  { key: 'status', label: 'Estado' },
] as const;

export type ResultColumnKey = (typeof RESULT_COLUMNS)[number]['key'];

export function resultColumnLabel(key: ResultColumnKey): string {
  return RESULT_COLUMNS.find((item) => item.key === key)?.label ?? key;
}
