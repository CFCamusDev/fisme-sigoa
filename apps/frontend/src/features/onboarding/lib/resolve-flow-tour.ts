import type { MyPermissionGrant } from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';
import type { FlowRole, FlowTour, FlowTourStep, TourProfile } from '../content/types';

export interface ResolvedFlowStep extends FlowTourStep {
  /** El usuario hace este paso («Tú» en el carril de roles). */
  readonly isYours: boolean;
}

const PROFILE_ROLE: Readonly<Record<TourProfile, FlowRole | null>> = {
  ADMINISTRATOR: 'ADMINISTRATOR',
  PRESIDENT: 'PRESIDENT',
  MEMBER: 'MEMBER',
  TEACHER: 'TEACHER',
  READER: null,
};

/**
 * Adapta un recorrido de flujo al usuario (D8): el paso de otro rol, o de una pantalla que no puede
 * abrir, sale centrado, sin enlace y sin permiso; el suyo conserva su destino. Función pura.
 */
export function resolveFlowTour(
  tour: FlowTour,
  profile: TourProfile,
  grants: readonly MyPermissionGrant[],
  secondary?: 'TEACHER',
): readonly ResolvedFlowStep[] {
  const myRoles = new Set<FlowRole>(['EVERYONE']);
  const own = PROFILE_ROLE[profile];
  if (own) {
    myRoles.add(own);
  }
  if (secondary) {
    myRoles.add(secondary);
  }

  return tour.steps.map((step) => {
    const isYours = step.roles.some((role) => myRoles.has(role));
    const canOpen =
      !step.requires || isPermissionGranted(grants, step.requires.permission, step.requires.scope);
    if (isYours && canOpen) {
      return { ...step, isYours };
    }
    const { requires: _requires, ...rest } = step;
    return { ...rest, target: { kind: 'center' as const }, isYours };
  });
}
