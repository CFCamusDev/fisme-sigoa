import type { ApiError } from '@/lib/api-error';
import { readableApiMessage } from '@/lib/validation-errors';

const GENERIC =
  'No se pudo completar la operación sobre los cursos del semestre. Intenta nuevamente.';
const SERVER_DOWN =
  'No se pudo completar la operación por un problema del servidor. Intenta de nuevo en unos minutos.';

function serverMessage(error: Partial<ApiError>): string | null {
  const candidate = readableApiMessage(error, '');
  return candidate.length > 0 ? candidate : null;
}

export function getCourseOfferingErrorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return GENERIC;
  }

  const apiErr = error as Partial<ApiError>;
  const message = serverMessage(apiErr);

  switch (apiErr.status) {
    case 400:
      return message ?? 'Los datos ingresados no son válidos. Revisa la información.';
    case 403:
      return 'No tienes permiso para gestionar los cursos del semestre.';
    case 404:
      return message ?? 'El curso, semestre o apertura seleccionada ya no existe.';
    case 409:
      return message ?? 'Ya existe este curso abierto en el semestre con ese grupo.';
    case 422:
      return message ?? 'El usuario seleccionado no es un docente activo.';
    default:
      break;
  }

  if (typeof apiErr.status === 'number' && apiErr.status >= 500) {
    return SERVER_DOWN;
  }

  return GENERIC;
}
