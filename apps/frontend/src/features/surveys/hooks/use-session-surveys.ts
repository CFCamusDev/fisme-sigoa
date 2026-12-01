import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ListSessionSurveysResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getSessionSurveys } from '../api/get-session-surveys';
import { surveyKeys } from './survey-keys';

export function useSessionSurveys(
  sessionId: string,
): UseQueryResult<ListSessionSurveysResponse, ApiError> {
  return useQuery<ListSessionSurveysResponse, ApiError>({
    queryKey: surveyKeys.bySession(sessionId),
    queryFn: () => getSessionSurveys(sessionId),
    enabled: sessionId.trim().length > 0,
  });
}
