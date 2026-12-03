import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { EditMinutesBody, MinutesDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { editMinutes } from '../api/minutes-api';
import { minutesKeys } from './minutes-keys';

export interface EditMinutesVariables {
  readonly minutesId: string;
  readonly body: EditMinutesBody;
}

/**
 * Guarda la edición del acta de la sesión. Un doble clic o un envío repetido comparten una sola
 * petición por acta (AGENTS §5). Tras un 404 o 409 se vuelve a leer el estado real del acta.
 */
export function useEditMinutes(
  sessionId: string,
): UseMutationResult<MinutesDto, ApiError, EditMinutesVariables> {
  const queryClient = useQueryClient();

  return useMutation<MinutesDto, ApiError, EditMinutesVariables>({
    mutationFn: ({ minutesId, body }) =>
      shareInFlight(`edit-minutes:${minutesId}`, () => editMinutes(minutesId, body)),
    retry: false,
    onSuccess: (minutes) => {
      queryClient.setQueryData(minutesKeys.bySession(sessionId), minutes);
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: minutesKeys.bySession(sessionId) });
      }
    },
  });
}
