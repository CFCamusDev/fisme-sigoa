import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { OnboardingProgressResponseDto } from '@sigoa/shared';
import { useAuth } from '@/hooks/use-auth';
import type { ApiError } from '@/lib/api-error';
import { getOnboardingProgress } from '../api/get-onboarding-progress';
import { onboardingKeys } from './onboarding-keys';

const STALE_TIME_MS = 60_000;

/**
 * Avance de «Primeros pasos» (HU-095, D2-6). Solo lectura: N observadores de la misma clave
 * comparten una sola petición en vuelo (TanStack Query), sin refetch al enfocar la ventana. El
 * cliente global ya no reintenta los errores 4xx (401/403).
 */
export function useOnboardingProgress(): UseQueryResult<OnboardingProgressResponseDto, ApiError> {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  return useQuery<OnboardingProgressResponseDto, ApiError>({
    queryKey: onboardingKeys.progress(userId),
    queryFn: getOnboardingProgress,
    enabled: Boolean(userId),
    staleTime: STALE_TIME_MS,
    refetchOnWindowFocus: false,
  });
}
