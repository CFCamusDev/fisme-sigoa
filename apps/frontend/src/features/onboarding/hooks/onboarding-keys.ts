export const onboardingKeys = {
  all: ['onboarding'] as const,
  /** Una sola clave por usuario: el Panel, el tour y el diálogo comparten una sola petición. */
  /** Prefijo de todas las cuentas: sirve para refrescar el avance tras una mutación. */
  progressAll: ['onboarding', 'progress'] as const,
  progress: (userId: string) => ['onboarding', 'progress', userId] as const,
};

/** `meta` de las mutaciones que pueden cambiar un hito de «Primeros pasos» (HU-095, D3-1). */
export const ONBOARDING_PROGRESS_REFRESH = {
  invalidates: [onboardingKeys.progressAll],
} as const;
