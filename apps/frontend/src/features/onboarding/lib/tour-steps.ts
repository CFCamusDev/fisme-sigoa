import type { TourNavGroup, TourStep } from '../types/tour.types';

export const TOUR_SELECTORS = {
  sidebar: '[data-tour="sidebar"]',
  helpMenu: '[data-tour="help-menu"]',
  userMenu: '[data-tour="user-menu"]',
} as const;

/**
 * Construye los pasos del tour a partir de los grupos de menú que el usuario puede ver
 * (reflejo de los permisos de su rol). Función pura: sin DOM ni red.
 */
export function buildTourSteps(groups: readonly TourNavGroup[]): readonly TourStep[] {
  const visibleGroups = groups.filter((group) => group.itemTitles.length > 0);

  const steps: TourStep[] = [
    {
      id: 'welcome',
      title: 'Te damos la bienvenida a SIGOA',
      description:
        'Este recorrido breve te muestra las pantallas principales a las que tienes acceso según tu rol.',
    },
  ];

  if (visibleGroups.length > 0) {
    steps.push({
      id: 'sidebar',
      selector: TOUR_SELECTORS.sidebar,
      title: 'Menú de navegación',
      description: 'Desde aquí accedes a las secciones del sistema disponibles para tu rol.',
    });
  }

  for (const group of visibleGroups) {
    steps.push({
      id: `group-${group.id}`,
      selector: TOUR_SELECTORS.sidebar,
      title: group.title,
      description: `Incluye: ${group.itemTitles.join(', ')}.`,
    });
  }

  steps.push(
    {
      id: 'help-menu',
      selector: TOUR_SELECTORS.helpMenu,
      title: 'Menú de ayuda',
      description: 'Desde aquí puedes volver a ver este recorrido cuando lo necesites.',
    },
    {
      id: 'user-menu',
      selector: TOUR_SELECTORS.userMenu,
      title: 'Tu cuenta',
      description: 'En este menú puedes cerrar tu sesión de forma segura.',
    },
  );

  return steps;
}
