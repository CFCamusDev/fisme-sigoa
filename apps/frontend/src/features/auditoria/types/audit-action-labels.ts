import type { AuditActionDto } from '@sigoa/shared';

/** Etiquetas en español de las acciones de auditoría (los valores del contrato están en inglés). */
export const AUDIT_ACTION_LABELS: Record<AuditActionDto, string> = {
  CREATE: 'Creación',
  UPDATE: 'Modificación',
  STATE_CHANGE: 'Cambio de estado',
  VOID: 'Anulación',
  LOGIN_SUCCESS: 'Inicio de sesión',
  LOGIN_FAILURE: 'Inicio de sesión fallido',
  ROLE_CHANGE: 'Cambio de rol',
  PERMISSION_CHANGE: 'Cambio de permisos',
  PARAMETER_CHANGE: 'Cambio de parámetro',
  DOWNLOAD: 'Descarga',
  PUBLIC_RESPONSE: 'Respuesta pública',
  ACCESS_DENIED: 'Acceso denegado',
};

export const AUDIT_FAILURE_REASON_LABELS = {
  SEQUENCE_GAP: 'Falta un registro de la secuencia',
  PREVIOUS_HASH_MISMATCH: 'El enlace con el registro anterior no coincide',
  HASH_MISMATCH: 'El contenido no coincide con su hash',
  HEAD_MISMATCH: 'La cadena no llega a la cabeza registrada',
} as const;
