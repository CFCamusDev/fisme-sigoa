import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { SurveyParticipationResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getSurveyParticipation } from '../api/get-survey-participation';
import { participationKeys } from './survey-keys';

export const PARTICIPATION_POLL_INTERVAL_MS = 15_000;

export interface UseSurveyParticipationOptions {
  readonly enabled?: boolean;
  readonly refetchIntervalMs?: number;
}

/**
 * Polls only while the survey is published; a closed survey no longer changes.
 */
export function participationRefetchInterval(
  data: SurveyParticipationResponse | undefined,
  intervalMs: number,
): number | false {
  return data?.surveyStatus === 'PUBLISHED' ? intervalMs : false;
}

export function useSurveyParticipation(
  surveyId: string,
  options: UseSurveyParticipationOptions = {},
): UseQueryResult<SurveyParticipationResponse, ApiError> {
  const intervalMs = options.refetchIntervalMs ?? PARTICIPATION_POLL_INTERVAL_MS;

  return useQuery<SurveyParticipationResponse, ApiError>({
    queryKey: participationKeys.bySurvey(surveyId),
    queryFn: () => getSurveyParticipation(surveyId),
    enabled: options.enabled ?? true,
    refetchInterval: (query) => participationRefetchInterval(query.state.data, intervalMs),
    refetchIntervalInBackground: false,
  });
}
