import {
  invitationDtoSchema,
  type InvitationDto,
  type RevokeInvitationRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function revokeInvitation(invitationId: string): Promise<InvitationDto> {
  const payload: RevokeInvitationRequest = {};
  const response = await apiClient.post<unknown>(
    `/invitations/${encodeURIComponent(invitationId)}/revoke`,
    payload,
  );
  return invitationDtoSchema.parse(response.data);
}
