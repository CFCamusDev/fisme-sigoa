import type { MyPermissionGrant } from '@sigoa/shared';
import type { FlowTour, TourProfile } from '../content/types';
import type { ResolvedTourStep } from './build-role-tour';
import { FLOW_ROLE_LABELS } from './flow-tours-for-screen';
import { resolveFlowTour, type FlowResolveContext } from './resolve-flow-tour';

/**
 * Convierte un recorrido de flujo en pasos del tour con su carril: quién lo hace, en qué pantalla,
 * si el usuario es esa persona («Tú») y el estado que puede ver. Intro y cierre no llevan carril.
 * Función pura.
 */
export function toFlowSteps(
  tour: FlowTour,
  profile: TourProfile,
  grants: readonly MyPermissionGrant[],
  secondary?: 'TEACHER',
  context?: FlowResolveContext,
): readonly ResolvedTourStep[] {
  return resolveFlowTour(tour, profile, grants, secondary, context).map((step) => ({
    id: step.id,
    title: step.title,
    text: step.text,
    target: step.target,
    ...(step.requires ? { requires: step.requires } : {}),
    ...(step.screen ? { screen: step.screen } : {}),
    ...(step.status ? { status: step.status } : {}),
    ...(step.opensNext ? { opensNext: true as const } : {}),
    ...(step.preview ? { preview: step.preview } : {}),
    ...(step.container ? { container: step.container } : {}),
    ...(step.emptyText ? { emptyText: step.emptyText } : {}),
    needs: [],
    ...(step.kind === 'step'
      ? {
          lane: {
            roles: step.roles.map((role) => FLOW_ROLE_LABELS[role]),
            isYours: step.isYours,
            ...(step.where ? { where: step.where } : {}),
          },
        }
      : {}),
  }));
}
