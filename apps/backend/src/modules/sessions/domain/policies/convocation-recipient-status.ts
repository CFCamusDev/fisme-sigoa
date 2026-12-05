export const CONVOCATION_RECIPIENT_STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;

export type ConvocationRecipientStatus = (typeof CONVOCATION_RECIPIENT_STATUSES)[number];

/** Código del motivo de fallo; nunca el texto del proveedor ni la dirección (HU-083, D7). */
export const CONVOCATION_FAILURE_REASONS = ['DELIVERY_FAILED'] as const;

export type ConvocationFailureReason = (typeof CONVOCATION_FAILURE_REASONS)[number];

/** Solo se reenvía a Pendiente o Fallida; nunca a Enviada. Una actualización crea un lote nuevo con filas Pendiente. */
export function isRetryable(status: ConvocationRecipientStatus): boolean {
  return status === 'PENDING' || status === 'FAILED';
}

/** Arrendamiento de un envío en curso: pasado este tiempo, un Pendiente puede reclamarse de nuevo (5 min). */
export const CONVOCATION_CLAIM_LEASE_MS = 5 * 60_000;

export function selectRetryable<T extends { readonly status: ConvocationRecipientStatus }>(
  recipients: readonly T[],
): readonly T[] {
  return recipients.filter((recipient) => isRetryable(recipient.status));
}
