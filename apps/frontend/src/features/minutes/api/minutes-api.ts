import {
  correctMinutesBodySchema,
  editMinutesBodySchema,
  signMinutesQuerySchema,
  minutesDtoSchema,
  returnMinutesToDraftBodySchema,
  submitMinutesForReviewBodySchema,
  type CorrectMinutesBody,
  type EditMinutesBody,
  type MinutesDto,
  type ReturnMinutesToDraftBody,
  type SignMinutesQuery,
  type SubmitMinutesForReviewBody,
} from '@sigoa/shared';
import { ApiError } from '@/lib/api-error';
import { apiClient } from '@/lib/axios';

/** Acta vigente de la sesión; `null` cuando todavía no se generó (404 → «sin acta»). */
export async function getSessionMinutes(sessionId: string): Promise<MinutesDto | null> {
  try {
    const response = await apiClient.get<unknown>(
      `/sessions/${encodeURIComponent(sessionId)}/minutes`,
    );
    return minutesDtoSchema.parse(response.data);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** Genera el acta en Borrador (HU-042, CA1): sin cuerpo; el servidor decide el correlativo. */
export async function generateMinutes(sessionId: string): Promise<MinutesDto> {
  const response = await apiClient.post<unknown>(
    `/sessions/${encodeURIComponent(sessionId)}/minutes`,
    {},
  );
  return minutesDtoSchema.parse(response.data);
}

/**
 * Guarda la agenda y los aportes del acta en Borrador (HU-043, CA1). `expectedUpdatedAt` es el
 * `updatedAt` leído: si otra persona guardó antes, el servidor responde 409.
 */
export async function editMinutes(minutesId: string, body: EditMinutesBody): Promise<MinutesDto> {
  const response = await apiClient.patch<unknown>(
    `/minutes/${encodeURIComponent(minutesId)}`,
    editMinutesBodySchema.parse(body),
  );
  return minutesDtoSchema.parse(response.data);
}

/** Envía un acta en Borrador a revisión (HU-044, CA1), congelando resultados y firmantes del Comité. */
export async function submitMinutesForReview(
  minutesId: string,
  body: SubmitMinutesForReviewBody,
): Promise<MinutesDto> {
  const response = await apiClient.post<unknown>(
    `/minutes/${encodeURIComponent(minutesId)}/review`,
    submitMinutesForReviewBodySchema.parse(body),
  );
  return minutesDtoSchema.parse(response.data);
}

/** Devuelve un acta En revisión a Borrador con comentario obligatorio (HU-044, CA2). */
export async function returnMinutesToDraft(
  minutesId: string,
  body: ReturnMinutesToDraftBody,
): Promise<MinutesDto> {
  const response = await apiClient.post<unknown>(
    `/minutes/${encodeURIComponent(minutesId)}/return`,
    returnMinutesToDraftBodySchema.parse(body),
  );
  return minutesDtoSchema.parse(response.data);
}

/**
 * Firma un acta En revisión subiendo el PDF firmado (HU-045, CA1): el archivo viaja como cuerpo binario
 * con su propio `Content-Type` (el valor por defecto del cliente es JSON y se sobrescribe) y
 * `expectedUpdatedAt` en la query.
 */
export async function signMinutes(
  minutesId: string,
  file: File,
  query: SignMinutesQuery,
): Promise<MinutesDto> {
  const response = await apiClient.post<unknown>(
    `/minutes/${encodeURIComponent(minutesId)}/sign`,
    file,
    {
      params: signMinutesQuerySchema.parse(query),
      headers: { 'Content-Type': file.type },
    },
  );
  return minutesDtoSchema.parse(response.data);
}

/**
 * Crea el acta de corrección de un acta Firmada con el motivo (HU-046, CA1). El servidor responde 201 con
 * la corrección en Borrador; la original sigue Firmada hasta que se firme la corrección.
 */
export async function correctMinutes(
  minutesId: string,
  body: CorrectMinutesBody,
): Promise<MinutesDto> {
  const response = await apiClient.post<unknown>(
    `/minutes/${encodeURIComponent(minutesId)}/correct`,
    correctMinutesBodySchema.parse(body),
  );
  return minutesDtoSchema.parse(response.data);
}

/** Consulta un acta por su id en cualquier estado, también una original Anulada (HU-046, CA2). */
export async function getMinutesById(minutesId: string): Promise<MinutesDto> {
  const response = await apiClient.get<unknown>(`/minutes/${encodeURIComponent(minutesId)}`);
  return minutesDtoSchema.parse(response.data);
}
