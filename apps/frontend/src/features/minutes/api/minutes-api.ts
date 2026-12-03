import { minutesDtoSchema, type MinutesDto } from '@sigoa/shared';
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
