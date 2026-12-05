export type SessionSurveyStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type SessionMinutesStatus = 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';

/**
 * Estado agregado de las encuestas de una sesión (HU-092, RF-032): PUBLISHED si alguna está abierta
 * a respuestas, si no DRAFT si alguna es borrador, si no CLOSED; `null` sin encuestas.
 */
export function aggregateSurveyStatus(
  statuses: readonly SessionSurveyStatus[],
): SessionSurveyStatus | null {
  if (statuses.includes('PUBLISHED')) {
    return 'PUBLISHED';
  }
  if (statuses.includes('DRAFT')) {
    return 'DRAFT';
  }
  return statuses.length > 0 ? 'CLOSED' : null;
}

/**
 * Estado del acta de una sesión (HU-092, RF-041). Recibe los estados ordenados del más reciente al más
 * antiguo: vale la primera acta no anulada (la vigente, igual que `findBySessionId`); si solo hay anuladas,
 * VOIDED; `null` sin actas.
 */
export function pickMinutesStatus(
  statusesNewestFirst: readonly SessionMinutesStatus[],
): SessionMinutesStatus | null {
  const live = statusesNewestFirst.find((status) => status !== 'VOIDED');
  if (live) {
    return live;
  }
  return statusesNewestFirst.length > 0 ? 'VOIDED' : null;
}
