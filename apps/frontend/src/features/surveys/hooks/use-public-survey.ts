import type { ResponseChannelValue } from '@sigoa/shared';
import { useQuery } from '@tanstack/react-query';
import { getPublicSurvey } from '../api/public-survey';

export const publicSurveyQueryKeys = {
  detail: (via: ResponseChannelValue, token: string) => ['public-survey', via, token] as const,
};

export function usePublicSurvey(via: ResponseChannelValue, token: string) {
  return useQuery({
    queryKey: publicSurveyQueryKeys.detail(via, token),
    queryFn: () => getPublicSurvey({ via, token }),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
