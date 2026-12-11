import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type {
  RegisterImprovementActionRequestDto,
  RegisterImprovementActionResponseDto,
} from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import { registerImprovementAction } from '../api/register-improvement-action';
import { improvementKeys } from './improvement-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

/** Misma solicitud, misma clave: un doble clic comparte una sola petición (AGENTS §5). */
function buildRegisterKey(input: RegisterImprovementActionRequestDto): string {
  return `register-improvement-action:${JSON.stringify(input)}`;
}

export function useRegisterImprovementAction(): UseMutationResult<
  RegisterImprovementActionResponseDto,
  ApiError,
  RegisterImprovementActionRequestDto
> {
  const queryClient = useQueryClient();

  return useMutation<
    RegisterImprovementActionResponseDto,
    ApiError,
    RegisterImprovementActionRequestDto
  >({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) =>
      shareInFlight(buildRegisterKey(input), () => registerImprovementAction(input)),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: improvementKeys.all });
    },
  });
}
