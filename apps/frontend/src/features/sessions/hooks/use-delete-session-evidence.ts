import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { deleteSessionEvidence } from '../api/session-evidences';
import { sessionKeys } from './session-keys';

export interface DeleteSessionEvidenceVariables {
  readonly sessionId: string;
  readonly evidenceId: string;
}

/** Elimina una evidencia; los llamadores simultáneos comparten una sola petición. */
export function useDeleteSessionEvidence(): UseMutationResult<
  void,
  ApiError,
  DeleteSessionEvidenceVariables
> {
  const queryClient = useQueryClient();

  return useMutation<void, ApiError, DeleteSessionEvidenceVariables>({
    mutationFn: ({ evidenceId }) =>
      shareInFlight(`delete-session-evidence:${evidenceId}`, () =>
        deleteSessionEvidence(evidenceId),
      ),
    retry: false,
    onSettled: (_data, error, variables) => {
      // Un 404 significa que ya no existe: se refresca la lista igual que tras un éxito.
      if (!error || error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: sessionKeys.evidences(variables.sessionId),
        });
      }
    },
  });
}
