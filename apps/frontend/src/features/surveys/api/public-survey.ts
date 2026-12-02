import {
  publicSurveySchema,
  submitResponseResultSchema,
  type PublicSurveyDto,
  type ResponseChannelValue,
  type SubmitInvitationResponseRequest,
  type SubmitResponseResult,
  type SubmitSessionResponseRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';
import { shareInFlight } from '@/lib/shared-in-flight';

export interface GetPublicSurveyParams {
  readonly via: ResponseChannelValue;
  readonly token: string;
}

export type SubmitPublicResponseParams =
  | {
      readonly via: 'INVITATION';
      readonly token: string;
      readonly body: SubmitInvitationResponseRequest;
    }
  | {
      readonly via: 'SESSION_LINK';
      readonly token: string;
      readonly body: SubmitSessionResponseRequest;
    };

function buildPublicBasePath(via: ResponseChannelValue, token: string): string {
  const encoded = encodeURIComponent(token);
  return via === 'INVITATION' ? `/public/surveys/${encoded}` : `/public/session-surveys/${encoded}`;
}

export async function getPublicSurvey(params: GetPublicSurveyParams): Promise<PublicSurveyDto> {
  const response = await apiClient.get<unknown>(buildPublicBasePath(params.via, params.token));
  return publicSurveySchema.parse(response.data);
}

export async function submitPublicResponse(
  params: SubmitPublicResponseParams,
): Promise<SubmitResponseResult> {
  const key = `public-response:${params.via}:${params.token}`;
  return shareInFlight(key, async () => {
    const response = await apiClient.post<unknown>(
      `${buildPublicBasePath(params.via, params.token)}/responses`,
      params.body,
    );
    return submitResponseResultSchema.parse(response.data);
  });
}
