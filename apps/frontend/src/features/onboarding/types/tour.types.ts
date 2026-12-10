/**
 * Un paso del tour guiado (HU-073). Si `selector` no se resuelve a un elemento visible,
 * el paso se muestra centrado en pantalla.
 */
export interface TourStep {
  readonly id: string;
  readonly selector?: string;
  readonly title: string;
  readonly description: string;
}

/** Grupo de menú ya filtrado por los permisos del usuario. */
export interface TourNavGroup {
  readonly id: string;
  readonly title: string;
  readonly itemTitles: readonly string[];
}
