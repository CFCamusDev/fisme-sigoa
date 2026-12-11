import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { RegisterStudyPlanRequest, StudyPlanDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { registerStudyPlan } from '../api/register-study-plan';
import { studyPlanKeys } from './study-plan-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

function buildRegisterStudyPlanKey(input: RegisterStudyPlanRequest): string {
  return `register-study-plan:${input.curriculumNumber}:${input.version}:${String(input.makeCurrent)}`;
}

export function useRegisterStudyPlan(): UseMutationResult<
  StudyPlanDto,
  ApiError,
  RegisterStudyPlanRequest
> {
  const queryClient = useQueryClient();

  return useMutation<StudyPlanDto, ApiError, RegisterStudyPlanRequest>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) =>
      shareInFlight(buildRegisterStudyPlanKey(input), () => registerStudyPlan(input)),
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
