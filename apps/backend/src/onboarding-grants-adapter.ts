import type { OnboardingGrantsReader } from './modules/reportes/index.js';

export interface OnboardingGrantsAdapterDependencies {
  readonly myPermissions: {
    execute(command: { actorId: string }): Promise<{
      permissions: readonly { code: string; scope: 'GLOBAL' | 'OWN' }[];
    }>;
  };
}

/**
 * Adaptador de composición de «Primeros pasos» (HU-095, D6): entrega a `reportes` las concesiones
 * efectivas del actor sin que el módulo importe nada de `authorization`.
 */
export function createOnboardingGrantsReader(
  deps: OnboardingGrantsAdapterDependencies,
): OnboardingGrantsReader {
  return {
    async listGrants(actorId) {
      const { permissions } = await deps.myPermissions.execute({ actorId });
      return permissions.map(({ code, scope }) => ({ code, scope }));
    },
  };
}
