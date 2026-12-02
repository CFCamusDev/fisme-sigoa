import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { InvitationDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { revokeInvitation } from '../api/revoke-invitation';
import { invitationKeys } from './invitation-keys';

export function useRevokeInvitation(
  surveyId: string,
): UseMutationResult<InvitationDto, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<InvitationDto, ApiError, string>({
    mutationFn: (invitationId) =>
      shareInFlight(`revoke-invitation:${invitationId}`, () => revokeInvitation(invitationId)),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invitationKeys.bySurvey(surveyId) });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: invitationKeys.bySurvey(surveyId) });
      }
    },
  });
}
