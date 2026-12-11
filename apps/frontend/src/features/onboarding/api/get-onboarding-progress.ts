import {
  onboardingProgressResponseSchema,
  type OnboardingProgressResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

/** Avance de «Primeros pasos» del usuario autenticado (HU-095, D6). Solo lectura. */
export async function getOnboardingProgress(): Promise<OnboardingProgressResponseDto> {
  const response = await apiClient.get<unknown>('/me/onboarding-progress');
  return onboardingProgressResponseSchema.parse(response.data);
}
