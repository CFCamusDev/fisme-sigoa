import {
  sessionConvocationDtoSchema,
  type ConvokeSessionRequest,
  type SessionConvocationDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ConvokeSessionVariables {
  readonly sessionId: string;
  readonly data: ConvokeSessionRequest;
}

export async function convokeSession({
  sessionId,
  data,
}: ConvokeSessionVariables): Promise<SessionConvocationDto> {
  const response = await apiClient.post<unknown>(`/sessions/${sessionId}/convocations`, data);
  return sessionConvocationDtoSchema.parse(response.data);
}
