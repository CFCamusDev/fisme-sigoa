import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SessionEvidenceDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  addSessionEvidenceLink,
  type AddSessionEvidenceLinkVariables,
} from '../api/session-evidences';
import { sessionKeys } from './session-keys';

/** Registra un enlace como evidencia; un doble envío comparte una sola petición. */
export function useAddSessionEvidenceLink(): UseMutationResult<
  SessionEvidenceDto,
  ApiError,
  AddSessionEvidenceLinkVariables
> {
  const queryClient = useQueryClient();

  return useMutation<SessionEvidenceDto, ApiError, AddSessionEvidenceLinkVariables>({
    mutationFn: (variables) =>
      shareInFlight(
        `add-session-evidence-link:${variables.sessionId}:${variables.url}:${variables.description}`,
        () => addSessionEvidenceLink(variables),
      ),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: sessionKeys.evidences(variables.sessionId) });
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: sessionKeys.evidences(variables.sessionId),
        });
      }
    },
  });
}
