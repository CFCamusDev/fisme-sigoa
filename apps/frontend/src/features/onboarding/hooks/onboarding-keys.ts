export const onboardingKeys = {
  all: ['onboarding'] as const,
  /** Una sola clave por usuario: el Panel, el tour y el diálogo comparten una sola petición. */
  progress: (userId: string) => ['onboarding', 'progress', userId] as const,
};
