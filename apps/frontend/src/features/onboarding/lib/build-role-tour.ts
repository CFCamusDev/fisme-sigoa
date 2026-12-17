import type { MyPermissionGrant, OnboardingMilestoneKey } from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';
import type { PageAnchorId } from '../content/page-anchors';
import type { TourPreviewId } from '../content/tour-previews';
import type { RoleTour, RoleTourStep, TourProfile, TourTarget } from '../content/types';

/** Máximo de pasos de un tour (CA1). */
export const MAX_TOUR_STEPS = 8;

export type MilestoneProgress = ReadonlyMap<OnboardingMilestoneKey, 'DONE' | 'PENDING'>;

export interface ResolvedNeed {
  readonly key: OnboardingMilestoneKey;
  readonly done: boolean;
}

/** Paso ya filtrado por permisos, con el estado real de sus requisitos si hay avance. */
export interface ResolvedTourStep extends Omit<RoleTourStep, 'needs' | 'target'> {
  readonly target: TourTarget;
  readonly needs: readonly ResolvedNeed[];
  /** Carril de roles de un paso de flujo: quién lo hace y si es el usuario («Tú»). */
  readonly lane?: {
    readonly roles: readonly string[];
    readonly isYours: boolean;
    /** Pantalla donde se hace el paso. */
    readonly where?: string;
  };
  /** Pantalla (patrón) del paso de un flujo; sirve para reanudar el recorrido al navegar. */
  readonly screen?: string;
  /** Estado que el usuario puede ver en un paso de flujo. */
  readonly status?: string;
  /** Pulsar el elemento resaltado abre la pantalla del paso siguiente. */
  readonly opensNext?: true;
  /** Vista previa de ejemplo cuando el elemento real no existe por falta de datos. */
  readonly preview?: { readonly id: TourPreviewId; readonly item?: string };
  /** Contenedor real donde anclar el paso cuando falta el elemento exacto. */
  readonly container?: PageAnchorId;
  /** Texto del paso mientras se muestra la vista previa. */
  readonly emptyText?: string;
}

export interface BuiltRoleTour {
  readonly profile: TourProfile;
  readonly steps: readonly ResolvedTourStep[];
}

export interface BuildRoleTourInput {
  readonly tours: Readonly<Record<TourProfile, RoleTour>>;
  readonly profile: TourProfile;
  readonly secondary?: 'TEACHER';
  readonly grants: readonly MyPermissionGrant[];
  /** Avance real; sin él los requisitos no se dibujan (HU-095, D-9). */
  readonly progress?: MilestoneProgress;
}

const ALSO_TEACHER_STEP: RoleTourStep = {
  id: 'also-teacher',
  target: { kind: 'region', name: 'help-menu' },
  title: 'También eres docente',
  text: 'Además de tu rol principal tienes cursos y mediciones propias. En Ayuda, «Ver tour de Docente» te lleva por ese recorrido.',
};

function isStepAllowed(step: RoleTourStep, grants: readonly MyPermissionGrant[]): boolean {
  return (
    !step.requires || isPermissionGranted(grants, step.requires.permission, step.requires.scope)
  );
}

function isHelpStep(step: RoleTourStep): boolean {
  return step.target.kind === 'region' && step.target.name === 'help-menu';
}

function resolveNeeds(step: RoleTourStep, progress: MilestoneProgress | undefined): ResolvedNeed[] {
  if (!progress || !step.needs) {
    return [];
  }
  return step.needs.flatMap((key) => {
    const state = progress.get(key);
    return state ? [{ key, done: state === 'DONE' }] : [];
  });
}

/**
 * Construye el tour del perfil: descarta los pasos cuyo permiso no tiene el usuario (D2),
 * reemplaza el paso final de Ayuda por «También eres docente» con dos perfiles (D3) y limita a
 * `MAX_TOUR_STEPS`. Función pura: sin DOM ni red.
 */
export function buildRoleTour(input: BuildRoleTourInput): BuiltRoleTour {
  const { tours, profile, secondary, grants, progress } = input;
  const allowed = tours[profile].steps.filter((step) => isStepAllowed(step, grants));

  let steps: readonly RoleTourStep[] = allowed;
  if (secondary === 'TEACHER') {
    const withoutHelp = allowed.filter((step) => !isHelpStep(step));
    steps = [...withoutHelp, ALSO_TEACHER_STEP];
  }

  return {
    profile,
    steps: steps
      .slice(0, MAX_TOUR_STEPS)
      .map((step) => ({ ...step, needs: resolveNeeds(step, progress) })),
  };
}
