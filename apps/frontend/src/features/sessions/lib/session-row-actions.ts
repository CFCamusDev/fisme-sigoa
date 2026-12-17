/**
 * Botones de la fila de la tabla de sesiones.
 * Los usa la pantalla real y la vista de ejemplo del recorrido guiado (HU-095, T-095-37), de modo
 * que sus textos no se desincronizan.
 */
export const SESSION_ROW_ACTIONS = [
  { key: 'survey', label: 'Encuestas' },
  { key: 'minutes', label: 'Acta' },
  { key: 'attendees', label: 'Asistentes' },
  { key: 'convocation', label: 'Convocatoria' },
  { key: 'evidences', label: 'Evidencias' },
  { key: 'edit', label: 'Editar' },
] as const;

export type SessionRowActionKey = (typeof SESSION_ROW_ACTIONS)[number]['key'];

export function sessionRowActionLabel(key: SessionRowActionKey): string {
  return SESSION_ROW_ACTIONS.find((item) => item.key === key)?.label ?? key;
}
