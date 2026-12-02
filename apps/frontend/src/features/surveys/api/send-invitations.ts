import {
  invitationsBatchResultSchema,
  type InvitationsBatchResult,
  type SendInvitationsRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function sendInvitations(surveyId: string): Promise<InvitationsBatchResult> {
  const payload: SendInvitationsRequest = {};
  const response = await apiClient.post<unknown>(
    `/surveys/${encodeURIComponent(surveyId)}/invitations`,
    payload,
  );
  return invitationsBatchResultSchema.parse(response.data);
}
