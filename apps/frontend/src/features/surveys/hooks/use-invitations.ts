import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { InvitationStatusValue, ListSurveyInvitationsResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getSurveyInvitations } from '../api/get-invitations';
import { invitationKeys } from './invitation-keys';

export interface UseSurveyInvitationsOptions {
  readonly page: number;
  readonly pageSize: number;
  readonly status?: InvitationStatusValue;
  readonly enabled?: boolean;
}

export function useSurveyInvitations(
  surveyId: string,
  options: UseSurveyInvitationsOptions,
): UseQueryResult<ListSurveyInvitationsResponse, ApiError> {
  const params = {
    page: options.page,
    pageSize: options.pageSize,
    ...(options.status !== undefined ? { status: options.status } : {}),
  };

  return useQuery<ListSurveyInvitationsResponse, ApiError>({
    queryKey: invitationKeys.list(surveyId, params),
    queryFn: () => getSurveyInvitations(surveyId, params),
    enabled: options.enabled ?? true,
  });
}
