import type { MyPermissionGrant } from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';
import type {
  FlowRole,
  FlowTour,
  FlowTourStep,
  TourRequirement,
  TourTarget,
  TourProfile,
} from '../content/types';
import type { PageAnchorId } from '../content/page-anchors';
import type { TourPreviewId } from '../content/tour-previews';
import type { MilestoneProgress } from './build-role-tour';
import { matchesScreen } from './flow-tours-for-screen';
import { screenLabel } from './screen-label';

export interface ResolvedFlowStep {
  readonly id: string;
  readonly roles: readonly FlowRole[];
  readonly title: string;
  readonly text: string;
  readonly kind: 'intro' | 'step' | 'closing';
  /** El usuario hace este paso («Tú» en el carril de roles). */
  readonly isYours: boolean;
  readonly target: Extract<TourTarget, { kind: 'nav' | 'page' | 'center' }>;
  readonly requires?: TourRequirement;
  /** Pantalla (patrón) donde se hace el paso. */
  readonly screen?: string;
  /** Nombre de esa pantalla para «Lo hace: rol · en pantalla». */
  readonly where?: string;
  /** Estado que el usuario puede ver, solo si recibe el hito del paso (nunca se inventa). */
  readonly status?: string;
  /** Pulsar el elemento resaltado abre la pantalla del paso siguiente. */
  readonly opensNext?: true;
  readonly preview?: { readonly id: TourPreviewId; readonly item?: string };
  readonly container?: PageAnchorId;
  readonly emptyText?: string;
}

export interface FlowResolveContext {
  /** Ruta que el usuario tiene abierta: el paso de esa pantalla resalta su lugar exacto. */
  readonly currentPath?: string;
  readonly progress?: MilestoneProgress;
}

const PROFILE_ROLE: Readonly<Record<TourProfile, FlowRole | null>> = {
  ADMINISTRATOR: 'ADMINISTRATOR',
  PRESIDENT: 'PRESIDENT',
  MEMBER: 'MEMBER',
  TEACHER: 'TEACHER',
  READER: null,
};

function resolveStatus(step: FlowTourStep, progress: MilestoneProgress | undefined) {
  if (!step.status || !progress) {
    return undefined;
  }
  const state = progress.get(step.status.key);
  if (!state) {
    return undefined;
  }
  return state === 'DONE' ? step.status.done : step.status.pending;
}

/**
 * Adapta un recorrido de flujo al usuario (D13). Intro y cierre salen centrados. Los demás pasos
 * conservan su pantalla aunque los haga otro rol: en la pantalla abierta resaltan su lugar exacto;
 * en otra, el enlace del menú con «Ir a …» solo si el usuario puede abrirla (RS-002); si no puede,
 * salen como recuadro centrado sin enlace. El estado solo aparece si el usuario recibe ese hito.
 * Función pura.
 */
export function resolveFlowTour(
  tour: FlowTour,
  profile: TourProfile,
  grants: readonly MyPermissionGrant[],
  secondary?: 'TEACHER',
  context: FlowResolveContext = {},
): readonly ResolvedFlowStep[] {
  const myRoles = new Set<FlowRole>(['EVERYONE']);
  const own = PROFILE_ROLE[profile];
  if (own) {
    myRoles.add(own);
  }
  if (secondary) {
    myRoles.add(secondary);
  }

  return tour.steps.map((step): ResolvedFlowStep => {
    const { screen } = step;
    const isYours = step.roles.some((role) => myRoles.has(role));
    const status = resolveStatus(step, context.progress);
    const where = screen ? screenLabel(screen) : undefined;
    const base = {
      id: step.id,
      roles: step.roles,
      title: step.title,
      text: step.text,
      kind: step.kind ?? 'step',
      isYours,
      ...(screen ? { screen } : {}),
      ...(where ? { where } : {}),
      ...(status ? { status } : {}),
      ...(step.opensNext ? { opensNext: true as const } : {}),
      ...(step.preview ? { preview: step.preview } : {}),
      ...(step.container ? { container: step.container } : {}),
      ...(step.emptyText ? { emptyText: step.emptyText } : {}),
    };
    if (!screen || step.kind === 'intro' || step.kind === 'closing') {
      return { ...base, target: { kind: 'center' } };
    }
    if (context.currentPath !== undefined && matchesScreen(screen, context.currentPath)) {
      return step.anchor
        ? { ...base, target: { kind: 'page', anchor: step.anchor } }
        : { ...base, target: { kind: 'nav', href: screen } };
    }
    const canOpen =
      !step.requires || isPermissionGranted(grants, step.requires.permission, step.requires.scope);
    if (canOpen && !screen.includes('$')) {
      return {
        ...base,
        target: { kind: 'nav', href: screen },
        ...(step.requires ? { requires: step.requires } : {}),
      };
    }
    return { ...base, target: { kind: 'center' } };
  });
}
