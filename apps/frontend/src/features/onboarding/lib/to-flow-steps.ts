import type { MyPermissionGrant } from '@sigoa/shared';
import type { FlowTour, TourProfile } from '../content/types';
import type { ResolvedTourStep } from './build-role-tour';
import { FLOW_ROLE_LABELS } from './flow-tours-for-screen';
import { resolveFlowTour } from './resolve-flow-tour';

/**
 * Convierte un recorrido de flujo en pasos del tour con su carril de roles: quién hace el paso y
 * si el usuario es esa persona («Tú»). Función pura.
 */
export function toFlowSteps(
  tour: FlowTour,
  profile: TourProfile,
  grants: readonly MyPermissionGrant[],
  secondary?: 'TEACHER',
): readonly ResolvedTourStep[] {
  return resolveFlowTour(tour, profile, grants, secondary).map((step) => ({
    id: step.id,
    title: step.title,
    text: step.text,
    target: step.target,
    ...(step.requires ? { requires: step.requires } : {}),
    needs: [],
    lane: {
      roles: step.roles.map((role) => FLOW_ROLE_LABELS[role]),
      isYours: step.isYours,
    },
  }));
}
