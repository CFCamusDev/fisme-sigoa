import { ApiError } from '@/lib/api-error';

export const NOT_EVALUATED_REASON_LABELS = {
  DID_NOT_SUBMIT: 'No entregó',
  DISABLED: 'Inhabilitado',
  WITHDRAWN: 'Retirado',
  OTHER: 'Otro',
} as const;

export function getMeasurementErrorMessage(
  error: unknown,
  fallback = 'Ocurrió un error al procesar la medición.',
): string {
  if (error instanceof ApiError || error instanceof Error) {
    const msg = error.message.trim();
    if (msg.length > 0 && !msg.startsWith('[') && !msg.startsWith('{')) {
      return msg;
    }
  }
  return fallback;
}
