import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { InvitationsBatchResult } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { sendInvitations } from '../api/send-invitations';
import { invitationKeys } from './invitation-keys';

export function useSendInvitations(
  surveyId: string,
): UseMutationResult<InvitationsBatchResult, ApiError, void> {
  const queryClient = useQueryClient();

  return useMutation<InvitationsBatchResult, ApiError, void>({
    mutationFn: () =>
      shareInFlight(`send-invitations:${surveyId}`, () => sendInvitations(surveyId)),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invitationKeys.bySurvey(surveyId) });
    },
  });
}
