import {
  listSurveyInvitationsResponseSchema,
  type InvitationStatusValue,
  type ListSurveyInvitationsResponse,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface GetSurveyInvitationsParams {
  readonly page?: number;
  readonly pageSize?: number;
  readonly status?: InvitationStatusValue;
}

export async function getSurveyInvitations(
  surveyId: string,
  params: GetSurveyInvitationsParams = {},
): Promise<ListSurveyInvitationsResponse> {
  const response = await apiClient.get<unknown>(
    `/surveys/${encodeURIComponent(surveyId)}/invitations`,
    {
      params: {
        ...(params.page !== undefined ? { page: params.page } : {}),
        ...(params.pageSize !== undefined ? { pageSize: params.pageSize } : {}),
        ...(params.status !== undefined ? { status: params.status } : {}),
      },
    },
  );
  return listSurveyInvitationsResponseSchema.parse(response.data);
}
