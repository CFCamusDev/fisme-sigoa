import type { OnboardingMilestoneKey, PermissionScope } from '@sigoa/shared';
import type { PageAnchorId } from './page-anchors';
import type { TourPreviewId } from './tour-previews';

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

/**
 * Qué resalta un paso: un enlace exacto del menú, una región fija de la cabecera, un lugar de la
 * pantalla abierta (`page`, solo en recorridos de flujo) o nada (centrado).
 */
export type TourTarget =
  | { readonly kind: 'nav'; readonly href: string }
  | { readonly kind: 'region'; readonly name: 'help-menu' }
  | { readonly kind: 'page'; readonly anchor: PageAnchorId }
  | { readonly kind: 'center' };

/** Destinos de un tour por rol: nunca un lugar de pantalla. */
export type RoleTourTarget = Exclude<TourTarget, { kind: 'page' }>;

export interface TourStepLink {
  readonly href: string;
  readonly label: string;
}

/** Un paso del tour por rol. `needs` alimenta los chips «Antes necesitas» cuando hay avance real. */
export interface RoleTourStep {
  readonly id: string;
  readonly target: RoleTourTarget;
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

/** Estado de un paso de flujo: se muestra solo si el usuario recibe el hito (nunca se inventa). */
export interface FlowStepStatus {
  readonly key: OnboardingMilestoneKey;
  /** Texto con el hito cumplido. */
  readonly done: string;
  /** Texto con el hito pendiente. */
  readonly pending: string;
}

/**
 * Paso de un recorrido de flujo (D13). Hecho en una `screen` (patrón de ruta) por los `roles` (el
 * actor); `anchor` es el lugar exacto de la pantalla. Intro y cierre no tienen pantalla y salen
 * centrados. `requires` es el permiso para abrir la pantalla desde el menú (RS-002).
 */
export interface FlowTourStep {
  readonly id: string;
  readonly roles: readonly FlowRole[];
  readonly title: string;
  readonly text: string;
  readonly kind?: 'intro' | 'step' | 'closing';
  readonly screen?: string;
  readonly anchor?: PageAnchorId;
  readonly status?: FlowStepStatus;
  readonly requires?: TourRequirement;
  /**
   * El elemento resaltado, al pulsarlo, abre la pantalla del paso siguiente: el recorrido guarda dónde
   * seguir y continúa allí (T-095-31).
   */
  readonly opensNext?: true;
  /**
   * Vista previa de ejemplo que se muestra mientras el paso está activo y el elemento real (`anchor`)
   * no existe por falta de datos (T-095-33).
   */
  readonly preview?: { readonly id: TourPreviewId; readonly item?: string };
  /**
   * Contenedor real (tabla, lista o columna de acciones) donde el paso se ancla cuando tiene registros
   * pero no el elemento exacto; mismo `screen` que el paso (T-095-36).
   */
  readonly container?: PageAnchorId;
  /** Texto del paso cuando se muestra el contenedor o la vista previa; con el elemento real se usa `text`. */
  readonly emptyText?: string;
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
