import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { ImprovementPlanDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { closeImprovementPlan } from '../api/improvement-plans';
import { improvementKeys, improvementPlanKeys } from './improvement-keys';

export function useCloseImprovementPlan(
  planId: string,
): UseMutationResult<ImprovementPlanDto, ApiError, void> {
  const queryClient = useQueryClient();

  return useMutation<ImprovementPlanDto, ApiError, void>({
    mutationFn: () =>
      shareInFlight(`close-improvement-plan:${planId}`, () => closeImprovementPlan(planId)),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.all });
      void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.detail(planId) });
      void queryClient.invalidateQueries({ queryKey: improvementKeys.all });
    },
  });
}
