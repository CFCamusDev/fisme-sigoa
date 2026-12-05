import {
  sessionLinkResponseSchema,
  type SessionLinkResponse,
  type SetSessionLinkRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface SetSessionLinkParams {
  readonly surveyId: string;
  readonly enabled: boolean;
}

export async function setSessionLink(params: SetSessionLinkParams): Promise<SessionLinkResponse> {
  const payload: SetSessionLinkRequest = { enabled: params.enabled };
  const response = await apiClient.post<unknown>(
    `/surveys/${encodeURIComponent(params.surveyId)}/session-link`,
    payload,
  );
  return sessionLinkResponseSchema.parse(response.data);
}
