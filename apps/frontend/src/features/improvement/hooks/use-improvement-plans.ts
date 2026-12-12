import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  CreateImprovementPlanRequestDto,
  ImprovementPlanDetailDto,
  ImprovementPlanDto,
  ListImprovementPlansResponseDto,
  ListResolutionsResponse,
  SubmitImprovementPlanRequestDto,
} from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  createImprovementPlan,
  getImprovementPlan,
  listImprovementPlans,
  listRegisteredPlanResolutions,
  submitImprovementPlanForApproval,
  type ListImprovementPlansParams,
} from '../api/improvement-plans';
import { improvementKeys, improvementPlanKeys } from './improvement-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useImprovementPlans(
  params: ListImprovementPlansParams = {},
): UseQueryResult<ListImprovementPlansResponseDto, ApiError> {
  return useQuery<ListImprovementPlansResponseDto, ApiError>({
    queryKey: improvementPlanKeys.list(params),
    queryFn: () => listImprovementPlans(params),
    staleTime: 30_000,
    retry: false,
  });
}

export function useImprovementPlan(
  planId: string,
): UseQueryResult<ImprovementPlanDetailDto, ApiError> {
  return useQuery<ImprovementPlanDetailDto, ApiError>({
    queryKey: improvementPlanKeys.detail(planId),
    queryFn: () => getImprovementPlan(planId),
    enabled: planId.trim().length > 0,
    staleTime: 30_000,
    retry: false,
  });
}

export function useRegisteredPlanResolutions(
  enabled = true,
): UseQueryResult<ListResolutionsResponse, ApiError> {
  return useQuery<ListResolutionsResponse, ApiError>({
    queryKey: improvementPlanKeys.registeredResolutions,
    queryFn: () => listRegisteredPlanResolutions(),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useCreateImprovementPlan(): UseMutationResult<
  ImprovementPlanDto,
  ApiError,
  CreateImprovementPlanRequestDto
> {
  const queryClient = useQueryClient();

  return useMutation<ImprovementPlanDto, ApiError, CreateImprovementPlanRequestDto>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) =>
      shareInFlight(`create-improvement-plan:${JSON.stringify(input)}`, () =>
        createImprovementPlan(input),
      ),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.all });
      void queryClient.invalidateQueries({ queryKey: improvementKeys.all });
    },
  });
}

export function useSubmitImprovementPlanForApproval(
  planId: string,
): UseMutationResult<ImprovementPlanDto, ApiError, SubmitImprovementPlanRequestDto> {
  const queryClient = useQueryClient();

  return useMutation<ImprovementPlanDto, ApiError, SubmitImprovementPlanRequestDto>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) =>
      shareInFlight(`submit-improvement-plan:${planId}:${JSON.stringify(input)}`, () =>
        submitImprovementPlanForApproval(planId, input),
      ),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.all });
      void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.detail(planId) });
    },
  });
}
