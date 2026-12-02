import {
  invitationsBatchResultSchema,
  type InvitationsBatchResult,
  type ResendInvitationsRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function resendInvitations(surveyId: string): Promise<InvitationsBatchResult> {
  const payload: ResendInvitationsRequest = {};
  const response = await apiClient.post<unknown>(
    `/surveys/${encodeURIComponent(surveyId)}/invitations/resend`,
    payload,
  );
  return invitationsBatchResultSchema.parse(response.data);
}
