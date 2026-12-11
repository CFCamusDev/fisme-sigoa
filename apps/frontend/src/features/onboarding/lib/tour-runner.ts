import { driver, type Driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import type { TourStep } from '../types/tour.types';

let activeDriver: Driver | null = null;
let driverFactory: typeof driver = driver;

function isVisible(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (element.getClientRects().length === 0) {
    return false;
  }
  const rect = element.getBoundingClientRect();
  // Un panel fuera de pantalla (menú lateral cerrado en móvil) no cuenta como visible.
  return rect.right > 0 && rect.left < window.innerWidth;
}

function toDriveStep(step: TourStep): DriveStep {
  const element = step.selector ? document.querySelector(step.selector) : null;
  return {
    ...(isVisible(element) ? { element } : {}),
    popover: { title: step.title, description: step.description },
  };
}

/**
 * Único punto de entrada para iniciar el tour. Mientras haya uno en curso, las llamadas
 * adicionales se ignoran (N llamadores → un solo tour). Devuelve `true` si inició uno.
 */
export function startTour(steps: readonly TourStep[]): boolean {
  if (activeDriver || steps.length === 0) {
    return false;
  }

  const instance = driverFactory({
    steps: steps.map(toDriveStep),
    popoverClass: 'sigoa-tour',
    showProgress: true,
    allowKeyboardControl: true,
    nextBtnText: 'Siguiente',
    prevBtnText: 'Anterior',
    doneBtnText: 'Finalizar',
    progressText: '{{current}} de {{total}}',
    onDestroyed: () => {
      if (activeDriver === instance) {
        activeDriver = null;
      }
    },
  });

  activeDriver = instance;
  instance.drive();
  return true;
}

export function isTourRunning(): boolean {
  return activeDriver !== null;
}

/** Inyecta una fábrica de Driver en pruebas sin contaminar otros archivos bajo `isolate: false`. */
export function setDriverFactoryForTests(factory: typeof driver | null): void {
  driverFactory = factory ?? driver;
}

/** Reinicia el tour activo; solo para pruebas. */
export function resetTourForTests(): void {
  activeDriver?.destroy();
  activeDriver = null;
}
