import type {
  ResponseChannelValue,
  SubmitInvitationResponseRequest,
  SubmitSessionResponseRequest,
} from '@sigoa/shared';
import { useMutation } from '@tanstack/react-query';
import { submitPublicResponse } from '../api/public-survey';

export function useSubmitPublicResponse(via: ResponseChannelValue, token: string) {
  return useMutation({
    mutationFn: (body: SubmitInvitationResponseRequest | SubmitSessionResponseRequest) =>
      via === 'INVITATION'
        ? submitPublicResponse({
            via: 'INVITATION',
            token,
            body: body as SubmitInvitationResponseRequest,
          })
        : submitPublicResponse({
            via: 'SESSION_LINK',
            token,
            body: body as SubmitSessionResponseRequest,
          }),
    retry: false,
  });
}
