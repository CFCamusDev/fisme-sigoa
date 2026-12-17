import type { ApiError } from '@/lib/api-error';
import { readableApiMessage } from '@/lib/validation-errors';

const GENERIC = 'No se pudo completar la operación sobre el acta. Intenta nuevamente.';
const SERVER_DOWN =
  'No se pudo completar la operación por un problema del servidor. Intenta de nuevo en unos minutos.';

/** Mensajes en español para consultar, generar o editar el acta (HU-042, HU-043). */
export function getMinutesErrorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return GENERIC;
  }
  const apiErr = error as Partial<ApiError>;
  const serverMessage = readableApiMessage(apiErr, '');
  switch (apiErr.status) {
    case 400:
      return serverMessage || 'La solicitud del acta no es válida.';
    case 403:
      return 'No tienes permiso para consultar, generar o editar actas.';
    case 404:
      return serverMessage || 'La sesión ya no existe. Vuelve a la lista de sesiones.';
    case 409:
      return serverMessage || 'No se puede generar el acta en el estado actual de la sesión.';
    case 502:
      return (
        serverMessage ||
        'Una evidencia fotográfica no superó la verificación de integridad. Avisa a soporte.'
      );
    case 503:
      return (
        serverMessage ||
        'No se pudieron recuperar las imágenes de las evidencias. Intenta nuevamente en unos momentos.'
      );
    default:
      break;
  }
  if (typeof apiErr.status === 'number' && apiErr.status >= 500) {
    return SERVER_DOWN;
  }
  return GENERIC;
}
