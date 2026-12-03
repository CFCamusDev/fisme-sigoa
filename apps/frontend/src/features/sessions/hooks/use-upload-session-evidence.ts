import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { SessionEvidenceDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  uploadSessionEvidence,
  type UploadSessionEvidenceVariables,
} from '../api/session-evidences';
import { sessionKeys } from './session-keys';

function buildUploadKey({ sessionId, file, kind, description }: UploadSessionEvidenceVariables) {
  return `upload-session-evidence:${sessionId}:${kind}:${file.name}:${file.size}:${file.lastModified}:${description}`;
}

/**
 * Punto de entrada único de la subida: un doble clic o un reenvío comparten una sola petición
 * (`shareInFlight`) y la interfaz deshabilita el botón mientras `isPending`.
 */
export function useUploadSessionEvidence(): UseMutationResult<
  SessionEvidenceDto,
  ApiError,
  UploadSessionEvidenceVariables
> {
  const queryClient = useQueryClient();

  return useMutation<SessionEvidenceDto, ApiError, UploadSessionEvidenceVariables>({
    mutationFn: (variables) =>
      shareInFlight(buildUploadKey(variables), () => uploadSessionEvidence(variables)),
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
