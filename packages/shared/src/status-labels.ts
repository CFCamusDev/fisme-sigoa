/** Etiquetas en español para los estados institucionales (paridad con `STATUS` del frontend, HU-096, T-096-50). */
export const STATUS_LABELS_ES: Readonly<Record<string, string>> = {
  PLANNED: 'Planificado',
  IN_PROGRESS: 'En ejecución',
  CONSOLIDATING: 'En consolidación',
  PENDING_APPROVAL: 'En aprobación',
  CLOSED: 'Cerrado',
  VOIDED: 'Anulado',
  DRAFT: 'Borrador',
  IN_REVIEW: 'En revisión',
  SIGNED: 'Firmada',
  REGISTERED: 'Registrada',
  APPROVED: 'Aprobada',
  PUBLISHED: 'Publicada',
  OBSOLETE: 'Obsoleta',
  PENDING: 'Pendiente',
  SENT: 'Enviada',
  FAILED: 'Fallida',
  ANSWERED: 'Respondida',
  EXPIRED: 'Expirada',
  REVOKED: 'Revocada',
  RETURNED: 'Devuelta',
  REVIEWED: 'Revisada',
  NOT_EVALUATED: 'No evaluado',
  IDENTIFIED: 'Identificada',
  IN_FOLLOW_UP: 'En seguimiento',
  IMPLEMENTED: 'Implementada',
  EVALUATED: 'Evaluada',
  IN_VALIDATION: 'En validación',
  CURRENT: 'Vigente',
  HISTORICAL: 'Histórica',
  PENDING_ACTIVATION: 'Pendiente de activación',
  ACTIVE: 'Activo',
  INACTIVE: 'Inactivo',
  MET: 'Logrado',
  NOT_MET: 'No logrado',
  COMPLETED: 'Completado',
  MISSING_DATA: 'Datos faltantes',
};

/** Devuelve el nombre en español de un estado o el valor original si no existe en el diccionario. */
export function statusLabelEs(status: string): string {
  return STATUS_LABELS_ES[status] ?? status;
}
