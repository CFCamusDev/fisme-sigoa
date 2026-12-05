import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SessionConvocationDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { convokeSession, type ConvokeSessionVariables } from '../api/convoke-session';
import { sessionKeys } from './session-keys';

function buildConvokeKey({ sessionId, data }: ConvokeSessionVariables): string {
  return `convoke-session:${sessionId}:${data.kind}`;
}

/**
 * Convoca (o actualiza) a la lista de una sesión. Un solo punto de entrada con promesa en vuelo
 * compartida: N llamadores simultáneos producen una sola petición (HU-083, RF-032).
 */
export function useConvokeSession(): UseMutationResult<
  SessionConvocationDto,
  ApiError,
  ConvokeSessionVariables
> {
  const queryClient = useQueryClient();

  return useMutation<SessionConvocationDto, ApiError, ConvokeSessionVariables>({
    mutationFn: (variables) =>
      shareInFlight(buildConvokeKey(variables), () => convokeSession(variables)),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: sessionKeys.convocations(variables.sessionId),
      });
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: sessionKeys.convocations(variables.sessionId),
        });
      }
    },
  });
}
