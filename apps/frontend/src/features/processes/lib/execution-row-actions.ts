/**
 * Botones de la fila de la tabla de ejecuciones de proceso.
 * Los usa la pantalla real y la vista de ejemplo del recorrido guiado (HU-095, T-095-37), de modo
 * que sus textos no se desincronizan.
 */
export const EXECUTION_ROW_ACTIONS = [
  { key: 'board', label: 'Ver tablero' },
  { key: 'schedule', label: 'Cronograma' },
] as const;

export type ExecutionRowActionKey = (typeof EXECUTION_ROW_ACTIONS)[number]['key'];

export function executionRowActionLabel(key: ExecutionRowActionKey): string {
  return EXECUTION_ROW_ACTIONS.find((item) => item.key === key)?.label ?? key;
}
