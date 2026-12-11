import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { StudyPlanDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { markStudyPlanCurrent } from '../api/mark-study-plan-current';
import { studyPlanKeys } from './study-plan-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useMarkStudyPlanCurrent(): UseMutationResult<StudyPlanDto, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<StudyPlanDto, ApiError, string>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (studyPlanId) =>
      shareInFlight(`mark-study-plan-current:${studyPlanId}`, () =>
        markStudyPlanCurrent(studyPlanId),
      ),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: studyPlanKeys.all });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: studyPlanKeys.all });
      }
    },
  });
}
