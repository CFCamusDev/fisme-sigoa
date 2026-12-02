import { sessionConvocationOverviewSchema, type SessionConvocationOverview } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function getSessionConvocations(
  sessionId: string,
): Promise<SessionConvocationOverview> {
  const response = await apiClient.get<unknown>(`/sessions/${sessionId}/convocations`);
  return sessionConvocationOverviewSchema.parse(response.data);
}
