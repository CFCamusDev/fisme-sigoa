import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { SurveyResultsResponse } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { getSurveyResults } from '../api/get-survey-results';
import { surveyResultsKeys } from './survey-keys';

export interface UseSurveyResultsOptions {
  readonly enabled?: boolean;
}

export function useSurveyResults(
  surveyId: string,
  options: UseSurveyResultsOptions = {},
): UseQueryResult<SurveyResultsResponse, ApiError> {
  return useQuery<SurveyResultsResponse, ApiError>({
    queryKey: surveyResultsKeys.bySurvey(surveyId),
    queryFn: () => getSurveyResults(surveyId),
    enabled: options.enabled ?? true,
  });
}
