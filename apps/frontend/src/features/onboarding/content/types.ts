import type { OnboardingMilestoneKey, PermissionScope } from '@sigoa/shared';

/**
 * Perfil del tour (HU-095, D1). Se deduce de los permisos del usuario, no del nombre de su rol
 * (RS-002): `READER` es el perfil de solo consulta (Director).
 */
export type TourProfile = 'ADMINISTRATOR' | 'PRESIDENT' | 'MEMBER' | 'TEACHER' | 'READER';

/** Permiso y alcance mínimos que el usuario necesita para ver un paso (D2). */
export interface TourRequirement {
  readonly permission: string;
  readonly scope: PermissionScope;
}

/** Qué resalta un paso: un enlace exacto del menú, una región fija de la cabecera o nada (centrado). */
export type TourTarget =
  | { readonly kind: 'nav'; readonly href: string }
  | { readonly kind: 'region'; readonly name: 'help-menu' }
  | { readonly kind: 'center' };

export interface TourStepLink {
  readonly href: string;
  readonly label: string;
}

/** Un paso del tour por rol. `needs` alimenta los chips «Antes necesitas» cuando hay avance real. */
export interface RoleTourStep {
  readonly id: string;
  readonly target: TourTarget;
  readonly title: string;
  readonly text: string;
  readonly requires?: TourRequirement;
  readonly needs?: readonly OnboardingMilestoneKey[];
  readonly link?: TourStepLink;
}

export interface RoleTour {
  readonly profile: TourProfile;
  readonly steps: readonly RoleTourStep[];
}

/** Rol que realiza un paso de un recorrido de flujo. */
export type FlowRole = 'ADMINISTRATOR' | 'PRESIDENT' | 'MEMBER' | 'TEACHER' | 'EVERYONE';

/** Paso de un recorrido de flujo; los de otros roles salen centrados y sin enlace (D8). */
export interface FlowTourStep {
  readonly id: string;
  readonly roles: readonly FlowRole[];
  readonly title: string;
  readonly text: string;
  readonly target: Extract<TourTarget, { kind: 'nav' | 'center' }>;
  readonly requires?: TourRequirement;
}

export interface FlowTour {
  readonly id: string;
  readonly title: string;
  /** Rutas (o patrones con `$param`) de las pantallas que ofrecen el botón «Cómo funciona». */
  readonly screens: readonly string[];
  /** Permiso adicional por pantalla (clave = patrón de `screens`): sin él, la pantalla no ofrece el recorrido. */
  readonly screenRequires?: Readonly<Record<string, TourRequirement>>;
  readonly steps: readonly FlowTourStep[];
}

/** Hito de la lista «Primeros pasos» (se alimenta de `GET /me/onboarding-progress`). */
export interface FirstStepMilestone {
  readonly key: OnboardingMilestoneKey;
  readonly label: string;
  readonly profiles: readonly TourProfile[];
  readonly href?: string;
  readonly requires?: TourRequirement;
}

export type GlossaryGroup = 'Conceptos' | 'Medición' | 'Documentos' | 'Anexos' | 'Estados';

/** Término del glosario del sistema (HU-095, CA7). Sin cifras de parámetros (RN-005). */
export interface GlossaryTerm {
  readonly id: string;
  readonly term: string;
  readonly definition: string;
  readonly aliases: readonly string[];
  readonly group: GlossaryGroup;
}
