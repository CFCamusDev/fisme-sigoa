import type { ApiError } from '@/lib/api-error';
import { readableApiMessage } from '@/lib/validation-errors';

const GENERIC = 'No se pudo completar la operación sobre la matrícula. Intenta nuevamente.';
const SERVER_DOWN =
  'No se pudo completar la operación por un problema del servidor. Intenta de nuevo en unos minutos.';

function serverMessage(error: Partial<ApiError>): string | null {
  const candidate = readableApiMessage(error, '');
  return candidate.length > 0 ? candidate : null;
}

export function getEnrollmentErrorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return GENERIC;
  }

  const apiErr = error as Partial<ApiError>;
  const message = serverMessage(apiErr);

  switch (apiErr.status) {
    case 400:
      return (
        message ?? 'Los datos del estudiante o del archivo no son válidos. Revisa la información.'
      );
    case 403:
      return 'No tienes permiso para gestionar la matrícula de este curso.';
    case 404:
      return message ?? 'El curso del semestre o la matrícula solicitada ya no existe.';
    case 409:
      return message ?? 'El estudiante ya está matriculado o el DNI pertenece a otro estudiante.';
    case 413:
      return 'El archivo Excel supera el tamaño máximo permitido de 2 MiB.';
    case 422:
      return message ?? 'No hay filas válidas para importar en el archivo seleccionado.';
    default:
      break;
  }

  if (typeof apiErr.status === 'number' && apiErr.status >= 500) {
    return SERVER_DOWN;
  }

  return GENERIC;
}
