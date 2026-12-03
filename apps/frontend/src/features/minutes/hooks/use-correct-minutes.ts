import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CorrectMinutesBody, MinutesDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { correctMinutes } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';

export interface CorrectMinutesVariables {
  readonly minutesId: string;
  readonly body: CorrectMinutesBody;
}

/**
 * Crea el acta de corrección de un acta Firmada (HU-046, CA1). Comparte una única petición en vuelo por
 * acta ante clics repetidos; tras éxito la caché de la sesión pasa a la corrección en Borrador y las
 * consultas por id se renuevan (la original ahora enlaza a su corrección).
 */
export function useCorrectMinutes(
  sessionId: string,
): UseMutationResult<MinutesDto, ApiError, CorrectMinutesVariables> {
  const queryClient = useQueryClient();

  return useMutation<MinutesDto, ApiError, CorrectMinutesVariables>({
    mutationFn: ({ minutesId, body }) =>
      shareInFlight(`correct-minutes:${minutesId}`, () => correctMinutes(minutesId, body)),
    retry: false,
    onSuccess: (minutes) => {
      queryClient.setQueryData(minutesKeys.bySession(sessionId), minutes);
      void queryClient.invalidateQueries({ queryKey: minutesKeys.byIdAll() });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
        void queryClient.invalidateQueries({ queryKey: minutesKeys.byIdAll() });
      }
    },
  });
}
