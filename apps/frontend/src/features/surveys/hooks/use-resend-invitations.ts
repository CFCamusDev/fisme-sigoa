import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { InvitationsBatchResult } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { resendInvitations } from '../api/resend-invitations';
import { invitationKeys } from './invitation-keys';

export function useResendInvitations(
  surveyId: string,
): UseMutationResult<InvitationsBatchResult, ApiError, void> {
  const queryClient = useQueryClient();

  return useMutation<InvitationsBatchResult, ApiError, void>({
    mutationFn: () =>
      shareInFlight(`resend-invitations:${surveyId}`, () => resendInvitations(surveyId)),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invitationKeys.bySurvey(surveyId) });
    },
  });
}
