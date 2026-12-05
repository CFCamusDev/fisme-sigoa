import { sessionConvocationDtoSchema, type SessionConvocationDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function retryConvocation(sessionId: string): Promise<SessionConvocationDto> {
  const response = await apiClient.post<unknown>(`/sessions/${sessionId}/convocations/retry`, {});
  return sessionConvocationDtoSchema.parse(response.data);
}
