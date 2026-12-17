import type { PageAnchorId } from './page-anchors';

export type TourPreviewShape = 'row-actions' | 'columns';

/**
 * Vistas previas de ejemplo de los pasos de un recorrido de flujo que, sin datos, no tienen un
 * elemento real que resaltar (HU-095, T-095-33). Cada una pertenece a una pantalla y se ancla con su
 * propio lugar de pantalla; nunca lleva cifras ni datos inventados (RN-005).
 */
export const TOUR_PREVIEWS = {
  'row-actions-instruments': {
    screen: '/cursos-semestre/$offeringId/instrumentos',
    shape: 'row-actions',
    items: ['measure', 'open'],
    anchor: 'preview-row-actions-instruments',
  },
  'row-actions-sessions': {
    screen: '/sesiones',
    shape: 'row-actions',
    items: ['survey', 'minutes', 'attendees', 'convocation', 'evidences', 'edit'],
    anchor: 'preview-row-actions-sessions',
  },
  'columns-results': {
    screen: '/resultados',
    shape: 'columns',
    items: ['attribute', 'direct', 'indirect', 'combined', 'goal', 'status'],
    anchor: 'preview-columns-results',
  },
  'row-actions-executions': {
    screen: '/ejecuciones',
    shape: 'row-actions',
    items: ['board', 'schedule'],
    anchor: 'preview-row-actions-executions',
  },
} as const satisfies Readonly<
  Record<
    string,
    {
      screen: string;
      shape: TourPreviewShape;
      /** Claves (`data-tour-item`) de los encabezados o botones que la pantalla aporta a la vista. */
      items: readonly string[];
      anchor: PageAnchorId;
    }
  >
>;

export type TourPreviewId = keyof typeof TOUR_PREVIEWS;

export const TOUR_PREVIEW_IDS = Object.keys(TOUR_PREVIEWS) as [TourPreviewId, ...TourPreviewId[]];
