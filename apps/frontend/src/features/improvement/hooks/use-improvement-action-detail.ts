import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  ActionFollowUpDto,
  AdvanceImprovementActionResponseDto,
  ImprovementActionDetailDto,
  RegisterActionFollowUpRequestDto,
} from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  advanceImprovementAction,
  getImprovementAction,
  registerActionFollowUp,
} from '../api/improvement-action-detail';
import { improvementKeys, improvementPlanKeys } from './improvement-keys';

/** La acción, su historial y el estado del plan cambian juntos: se revalidan juntos. */
function invalidateAction(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: improvementKeys.all });
  void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.all });
}

export function useImprovementAction(
  actionId: string,
): UseQueryResult<ImprovementActionDetailDto, ApiError> {
  return useQuery<ImprovementActionDetailDto, ApiError>({
    queryKey: improvementKeys.detail(actionId),
    queryFn: () => getImprovementAction(actionId),
    enabled: actionId.trim().length > 0,
    staleTime: 30_000,
    retry: false,
  });
}

/** Un doble clic comparte una sola petición por acción (AGENTS §5). */
export function useAdvanceImprovementAction(
  actionId: string,
): UseMutationResult<AdvanceImprovementActionResponseDto, ApiError, void> {
  const queryClient = useQueryClient();

  return useMutation<AdvanceImprovementActionResponseDto, ApiError, void>({
    mutationFn: () =>
      shareInFlight(`advance-improvement-action:${actionId}`, () =>
        advanceImprovementAction(actionId),
      ),
    retry: false,
    onSuccess: () => invalidateAction(queryClient),
  });
}

/** Misma solicitud, misma clave: un doble clic comparte una sola petición (AGENTS §5). */
export function useRegisterActionFollowUp(
  actionId: string,
): UseMutationResult<ActionFollowUpDto, ApiError, RegisterActionFollowUpRequestDto> {
  const queryClient = useQueryClient();

  return useMutation<ActionFollowUpDto, ApiError, RegisterActionFollowUpRequestDto>({
    mutationFn: (input) =>
      shareInFlight(`register-action-follow-up:${actionId}:${JSON.stringify(input)}`, () =>
        registerActionFollowUp(actionId, input),
      ),
    retry: false,
    onSuccess: () => invalidateAction(queryClient),
  });
}
