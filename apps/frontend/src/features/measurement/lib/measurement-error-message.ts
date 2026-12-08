import { ApiError } from '@/lib/api-error';

export const NOT_EVALUATED_REASON_LABELS = {
  DID_NOT_SUBMIT: 'No entregó',
  DISABLED: 'Inhabilitado',
  WITHDRAWN: 'Retirado',
  OTHER: 'Otro',
} as const;

export function getMeasurementErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message.trim().length > 0) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}
