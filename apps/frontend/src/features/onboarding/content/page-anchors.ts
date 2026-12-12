/**
 * Registro tipado de los lugares de pantalla que un recorrido de flujo puede resaltar (HU-095, D13).
 * La pantalla marca el elemento con `tourAnchor('id')`; un id mal escrito falla en `typecheck` y
 * `flow-anchors.test.tsx` comprueba que cada pantalla lo dibuja.
 */
export const PAGE_ANCHORS = {
  'offerings-list': { screen: '/cursos-semestre', label: 'Cursos del semestre' },
  'my-courses-list': { screen: '/mis-cursos', label: 'Lista de tus cursos' },
  'my-courses-instruments-button': { screen: '/mis-cursos', label: 'Instrumentos del curso' },
  'instrument-actions': {
    screen: '/cursos-semestre/$offeringId/instrumentos',
    label: 'Crear instrumento',
  },
  'instruments-table': {
    screen: '/cursos-semestre/$offeringId/instrumentos',
    label: 'Instrumentos del curso',
  },
  'instrument-measure-link': {
    screen: '/cursos-semestre/$offeringId/instrumentos',
    label: 'Registrar medición',
  },
  'instruments-pending-list': { screen: '/instrumentos-por-aprobar', label: 'Instrumentos' },
  'measurement-actions': {
    screen: '/cursos-semestre/$offeringId/medicion/$instrumentId',
    label: 'Acciones de la medición',
  },
  'measurements-pending-list': { screen: '/mediciones-por-revisar', label: 'Mediciones' },
  'results-list': { screen: '/resultados', label: 'Resultados por AG' },
  'results-direct-column': { screen: '/resultados', label: 'Logro directo' },
  'results-indirect-column': { screen: '/resultados', label: 'Logro indirecto' },
  'results-combined-column': { screen: '/resultados', label: 'Logro combinado' },
  'results-goal-column': { screen: '/resultados', label: 'Meta' },
  'results-unmet-alert': { screen: '/resultados', label: 'Alertas de AG sin meta' },
  'plans-actions': { screen: '/planes-mejora', label: 'Crear plan' },
  'plans-list': { screen: '/planes-mejora', label: 'Planes de mejora' },
  'resolutions-actions': { screen: '/resoluciones', label: 'Registrar resolución' },
  'resolutions-list': { screen: '/resoluciones', label: 'Resoluciones' },
  'sessions-actions': { screen: '/sesiones', label: 'Nueva sesión' },
  'sessions-survey-button': { screen: '/sesiones', label: 'Encuestas de la sesión' },
  'sessions-minutes-button': { screen: '/sesiones', label: 'Acta de la sesión' },
  'sessions-list': { screen: '/sesiones', label: 'Sesiones' },
  'executions-actions': { screen: '/ejecuciones', label: 'Nueva ejecución' },
  'executions-open-button': { screen: '/ejecuciones', label: 'Ver tablero' },
  'executions-list': { screen: '/ejecuciones', label: 'Ejecuciones' },
  'preview-row-actions-instruments': {
    screen: '/cursos-semestre/$offeringId/instrumentos',
    label: 'Ejemplo de la fila de un instrumento',
  },
  'preview-row-actions-sessions': {
    screen: '/sesiones',
    label: 'Ejemplo de la fila de una sesión',
  },
  'preview-columns-results': { screen: '/resultados', label: 'Ejemplo de las columnas de logro' },
  'preview-row-actions-executions': {
    screen: '/ejecuciones',
    label: 'Ejemplo de la fila de una ejecución',
  },
} as const satisfies Readonly<Record<string, { screen: string; label: string }>>;

export type PageAnchorId = keyof typeof PAGE_ANCHORS;

/** Nombre de las pantallas con parámetros de ruta, que no están en el menú lateral. */
export const PAGE_SCREEN_LABELS: Readonly<Record<string, string>> = {
  '/cursos-semestre/$offeringId/instrumentos': 'Instrumentos del curso',
  '/cursos-semestre/$offeringId/medicion/$instrumentId': 'Registro de medición',
};
