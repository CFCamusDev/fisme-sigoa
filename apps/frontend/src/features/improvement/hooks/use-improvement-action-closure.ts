import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import type {
  EvaluateActionImpactRequestDto,
  EvaluateActionImpactResponseDto,
  RegisterActionReportRequestDto,
  RegisterActionReportResponseDto,
} from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { evaluateActionImpact, registerActionReport } from '../api/improvement-action-closure';
import { improvementKeys, improvementPlanKeys } from './improvement-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

/** La acción, su informe y si el plan puede cerrarse cambian juntos: se revalidan juntos. */
function invalidateAction(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: improvementKeys.all });
  void queryClient.invalidateQueries({ queryKey: improvementPlanKeys.all });
}

/** Misma solicitud, misma clave: un doble clic comparte una sola petición (AGENTS §5). */
export function useRegisterActionReport(
  actionId: string,
): UseMutationResult<RegisterActionReportResponseDto, ApiError, RegisterActionReportRequestDto> {
  const queryClient = useQueryClient();

  return useMutation<RegisterActionReportResponseDto, ApiError, RegisterActionReportRequestDto>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) =>
      shareInFlight(`register-action-report:${actionId}:${JSON.stringify(input)}`, () =>
        registerActionReport(actionId, input),
      ),
    retry: false,
    onSuccess: () => invalidateAction(queryClient),
  });
}

/** Misma solicitud, misma clave: un doble clic comparte una sola petición (AGENTS §5). */
export function useEvaluateActionImpact(
  actionId: string,
): UseMutationResult<EvaluateActionImpactResponseDto, ApiError, EvaluateActionImpactRequestDto> {
  const queryClient = useQueryClient();

  return useMutation<EvaluateActionImpactResponseDto, ApiError, EvaluateActionImpactRequestDto>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) =>
      shareInFlight(`evaluate-action-impact:${actionId}:${JSON.stringify(input)}`, () =>
        evaluateActionImpact(actionId, input),
      ),
    retry: false,
    onSuccess: () => invalidateAction(queryClient),
  });
}
