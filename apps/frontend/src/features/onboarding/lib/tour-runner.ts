import { driver, type Driver, type DriveStep, type PopoverDOM } from 'driver.js';
import 'driver.js/dist/driver.css';
import { NAV_GROUPS } from '@/components/layout/nav-items';
import { useSidebarStore } from '@/stores/sidebar.store';
import { TOUR_PREVIEWS } from '../content/tour-previews';
import type { TourTarget } from '../content/types';
import { useTourPreviewStore } from '../stores/tour-preview.store';
import type { ResolvedTourStep } from './build-role-tour';
import { renderTourPopover } from './tour-popover';

export interface StartTourOptions {
  /** Texto del encabezado del popover (nombre del perfil). */
  readonly eyebrow?: string;
  /** Navega a la pantalla del paso desde «Ir a …» (cierra el tour antes). */
  readonly onNavigate?: (href: string, stepIndex: number) => void;
  /**
   * El usuario pulsó el elemento resaltado de un paso `opensNext`: recibe el índice del paso donde
   * seguir en la pantalla que se abre (el recorrido se cierra y el enlace navega solo).
   */
  readonly onAdvance?: (nextIndex: number) => void;
  /** Ruta que el usuario ya tiene abierta: no se ofrece «Ir a …» hacia ella. */
  readonly currentPath?: () => string;
  /** Paso desde el que arranca el recorrido (al reanudar tras navegar). */
  readonly startIndex?: number;
}

/** Tope de fotogramas que se espera a que un enlace del menú quede visible y quieto (~1,5 s a 60 Hz). */
export const MAX_PREPARE_FRAMES = 90;
/** Fotogramas que se espera un elemento de pantalla ausente si la pantalla no está cargando. */
export const ABSENT_GRACE_FRAMES = 3;
/** Tope de fotogramas que se sigue esperando un elemento de pantalla ausente mientras la pantalla carga (~0,5 s). */
export const MAX_BUSY_FRAMES = 30;
/** Fotogramas que tarda una preparación antes de deshabilitar «Anterior» y «Siguiente». */
export const BUTTON_GRACE_FRAMES = 3;
/** Ancho (px) por debajo del cual el menú lateral es un panel móvil (`lg` de Tailwind = 1024 px). */
const COMPACT_VIEWPORT_QUERY = '(max-width: 1023px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

interface TourRun {
  readonly steps: readonly ResolvedTourStep[];
  readonly options: StartTourOptions;
  liveRegion: HTMLElement | null;
  returnFocus: HTMLElement | null;
  driver: Driver | null;
  /** El tour abrió el menú móvil: lo cierra al terminar. */
  openedMenu: boolean;
  /** Hay una preparación de paso en curso: las pulsaciones repetidas se ignoran. */
  isPreparing: boolean;
  pending: Promise<void> | null;
  /** Quita el oyente de clic del paso activo (`opensNext`). */
  disarm: (() => void) | null;
}

let activeRun: TourRun | null = null;
let driverFactory: typeof driver = driver;

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

function selectorFor(target: TourTarget): string | null {
  if (target.kind === 'nav') {
    return `[data-tour="nav:${target.href.replace(/["\\]/g, '\\$&')}"]`;
  }
  if (target.kind === 'region') {
    return `[data-tour="${target.name}"]`;
  }
  if (target.kind === 'page') {
    return `[data-tour="page:${target.anchor}"]`;
  }
  return null;
}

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

function findVisible(target: TourTarget): HTMLElement | null {
  const selector = selectorFor(target);
  if (!selector) {
    return null;
  }
  const element = document.querySelector(selector);
  if (!isVisible(element)) {
    return null;
  }
  if (target.kind === 'page') {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0 ? element : null;
  }
  return element;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

async function waitFrames(count: number): Promise<void> {
  for (let frame = 0; frame < count; frame += 1) {
    await nextFrame();
  }
}

/** La pantalla abierta marca con `aria-busy="true"` lo que aún está cargando (`LoadingState` y cargas propias). */
export function isScreenBusy(): boolean {
  return document.querySelector('main [aria-busy="true"]') !== null;
}

/**
 * Espera por señal, sin temporizadores: el enlace debe estar visible y su posición no cambiar entre
 * dos fotogramas (así termina la transición del panel o el despliegue del grupo). Con tope de fotogramas.
 */
async function waitForSettledElement(target: TourTarget): Promise<void> {
  const isScreenTarget = target.kind === 'page';
  let previous: string | null = null;
  let absentFrames = 0;
  let busyFrames = 0;
  for (let frame = 0; frame < MAX_PREPARE_FRAMES; frame += 1) {
    const element = findVisible(target);
    if (element) {
      const rect = element.getBoundingClientRect();
      const position = `${rect.left}:${rect.top}`;
      if (position === previous) {
        return;
      }
      previous = position;
    } else {
      previous = null;
      if (isScreenTarget) {
        // Un lugar de pantalla ausente: espera corta si la pantalla ya cargó, algo más si carga.
        if (isScreenBusy()) {
          absentFrames = 0;
          busyFrames += 1;
          if (busyFrames >= MAX_BUSY_FRAMES) {
            return;
          }
        } else {
          absentFrames += 1;
          if (absentFrames >= ABSENT_GRACE_FRAMES) {
            return;
          }
        }
      }
    }
    await nextFrame();
  }
}

/** Abre el menú móvil y despliega el grupo del enlace antes de resaltarlo (CA10). */
async function prepareStep(run: TourRun, step: ResolvedTourStep): Promise<void> {
  const { target } = step;
  const store = useSidebarStore.getState();
  const previews = useTourPreviewStore.getState();
  if (target.kind !== 'page') {
    previews.hide();
  }
  if (target.kind === 'page') {
    // El lugar está en la pantalla, no en el menú: si el tour abrió el menú móvil, se cierra antes.
    if (run.openedMenu) {
      run.openedMenu = false;
      store.close();
    }
    await waitForSettledElement(target);
    if (activeRun !== run) {
      previews.hide();
      return;
    }
    const containerSpec = containerTarget(step);
    if (findVisible(target) || (containerSpec && findVisible(containerSpec)) || !step.preview) {
      // Con elemento real o contenedor con datos, o sin vista de ejemplo para este paso, no queda
      // ninguna montada: la vista nunca se muestra junto a una tabla con registros.
      previews.hide();
      return;
    }
    // `show` es idempotente: entre pasos consecutivos con la misma vista no se desmonta ni se remonta.
    previews.show(step.preview.id);
    await waitForSettledElement(previewTarget(step.preview.id));
    if (activeRun !== run) {
      previews.hide();
    }
    return;
  }
  if (target.kind !== 'nav') {
    return;
  }
  const selector = selectorFor(target);
  if (selector && !document.querySelector(selector)) {
    const group = NAV_GROUPS.find((candidate) =>
      candidate.items.some((item) => item.href === target.href),
    );
    if (group) {
      store.expandGroup(group.id);
    }
  }
  if (matches(COMPACT_VIEWPORT_QUERY) && !store.mobileOpen) {
    store.open();
    run.openedMenu = true;
  }
  await waitForSettledElement(target);
}

function previewTarget(id: keyof typeof TOUR_PREVIEWS): TourTarget {
  return { kind: 'page', anchor: TOUR_PREVIEWS[id].anchor };
}

function containerTarget(step: ResolvedTourStep): TourTarget | null {
  return step.container ? { kind: 'page', anchor: step.container } : null;
}

type StepMode = 'real' | 'container' | 'preview' | 'none';

/**
 * Regla de anclaje de tres niveles: (1) el elemento real del paso; (2) el contenedor real con datos,
 * cuando falta el elemento exacto; (3) la vista de ejemplo que el ejecutor montó, solo si el
 * contenedor no tiene registros. Si ninguno existe, el paso sale centrado.
 */
function resolveStepElement(step: ResolvedTourStep): {
  element: HTMLElement | null;
  mode: StepMode;
} {
  const real = findVisible(step.target);
  if (real) {
    return { element: real, mode: 'real' };
  }
  const containerSpec = containerTarget(step);
  const container = containerSpec ? findVisible(containerSpec) : null;
  if (container) {
    return { element: container, mode: 'container' };
  }
  if (step.preview && useTourPreviewStore.getState().activePreview === step.preview.id) {
    const element = findVisible(previewTarget(step.preview.id));
    if (element) {
      // Cada paso resalta su encabezado o botón dentro de la vista; sin `item`, la vista completa.
      const item = step.preview.item
        ? element.querySelector<HTMLElement>(`[data-tour-item="${step.preview.item}"]`)
        : null;
      return { element: item ?? element, mode: 'preview' };
    }
  }
  return { element: null, mode: 'none' };
}

/** Un paso sin elemento visible sale centrado en pantalla (lo resuelve Driver sin `element`). */
function toDriveStep(step: ResolvedTourStep): DriveStep {
  const { element, mode } = resolveStepElement(step);
  return {
    ...(element ? { element } : {}),
    popover: {
      title: step.title,
      description:
        mode === 'container' || mode === 'preview' ? (step.emptyText ?? step.text) : step.text,
    },
  };
}

async function move(run: TourRun, instance: Driver, delta: 1 | -1): Promise<void> {
  if (run.isPreparing || activeRun !== run) {
    return;
  }
  const target = (instance.getActiveIndex() ?? 0) + delta;
  if (target >= run.steps.length) {
    instance.destroy();
    return;
  }
  const step = run.steps[target];
  if (target < 0 || !step) {
    return;
  }
  run.isPreparing = true;
  try {
    const preparation = prepareStep(run, step);
    // Los botones solo se deshabilitan si la preparación tarda más de unos fotogramas.
    const slow = await Promise.race([
      preparation.then(() => false),
      waitFrames(BUTTON_GRACE_FRAMES).then(() => true),
    ]);
    if (slow) {
      instance.updatePopover({ disableButtons: ['next', 'previous'] });
    }
    await preparation;
    if (activeRun !== run) {
      useTourPreviewStore.getState().hide();
      return;
    }
    instance.setSteps(run.steps.map(toDriveStep));
    instance.moveTo(target);
  } finally {
    run.isPreparing = false;
  }
}

function track(run: TourRun, promise: Promise<void>): void {
  const tracked = promise.finally(() => {
    if (run.pending === combined) {
      run.pending = null;
    }
  });
  // Una pulsación ignorada no debe ocultar la preparación que sigue en curso.
  const combined: Promise<void> = run.pending
    ? Promise.all([run.pending, tracked]).then(() => undefined)
    : tracked;
  run.pending = combined;
}

function navLabel(
  step: ResolvedTourStep,
  currentPath: string | undefined,
): { href: string; label: string } | null {
  if (step.target.kind !== 'nav') {
    return null;
  }
  const href = step.target.href;
  if (currentPath !== undefined && href === currentPath) {
    return null;
  }
  const item = NAV_GROUPS.flatMap((group) => group.items).find(
    (candidate) => candidate.href === href,
  );
  return item ? { href, label: `Ir a ${item.title}` } : null;
}

/** Región `aria-live` única del tour: anuncia el paso sin depender del popover. */
function createLiveRegion(): HTMLElement {
  const region = document.createElement('div');
  region.className = 'sr-only';
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('data-sigoa-tour-live', '');
  document.body.appendChild(region);
  return region;
}

/**
 * Paso `opensNext`: un solo oyente `click` en captura sobre el elemento resaltado. Al dispararse
 * guarda dónde seguir y cierra el recorrido; el enlace sigue su navegación. Se quita al cambiar de
 * paso y al destruir; sin elemento no hay oyente.
 */
function armAdvance(run: TourRun, instance: Driver, index: number, step: ResolvedTourStep): void {
  run.disarm?.();
  run.disarm = null;
  if (!step.opensNext) {
    return;
  }
  const element = findVisible(step.target);
  if (!element) {
    return;
  }
  const onClick = (): void => {
    run.disarm?.();
    run.disarm = null;
    run.options.onAdvance?.(index + 1);
    instance.destroy();
  };
  element.addEventListener('click', onClick, { capture: true, once: true });
  run.disarm = () => element.removeEventListener('click', onClick, { capture: true });
}

function renderPopover(run: TourRun, instance: Driver, popover: PopoverDOM, index: number): void {
  const step = run.steps[index];
  if (!step) {
    return;
  }
  armAdvance(run, instance, index, step);
  renderTourPopover(popover, {
    step,
    index,
    total: run.steps.length,
    eyebrow: run.options.eyebrow ?? 'Recorrido',
    link: navLabel(step, run.options.currentPath?.()),
    onNavigate: (href) => {
      instance.destroy();
      run.options.onNavigate?.(href, index);
    },
    onSkip: () => instance.destroy(),
  });
  if (run.liveRegion) {
    run.liveRegion.textContent = `Paso ${index + 1} de ${run.steps.length}: ${step.title}`;
  }
}

function restoreFocus(run: TourRun): void {
  const target = run.returnFocus?.isConnected
    ? run.returnFocus
    : document.querySelector<HTMLElement>('[data-tour="help-menu"]');
  target?.focus();
}

function createDriver(run: TourRun): Driver {
  run.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  run.liveRegion = createLiveRegion();
  const reducedMotion = matches(REDUCED_MOTION_QUERY);
  const instance = driverFactory({
    steps: run.steps.map(toDriveStep),
    popoverClass: 'sigoa-tour',
    showProgress: false,
    allowKeyboardControl: true,
    closeBtnLabel: 'Cerrar recorrido',
    animate: !reducedMotion,
    smoothScroll: !reducedMotion,
    stagePadding: 6,
    stageRadius: 8,
    overlayOpacity: 0.6,
    nextBtnText: 'Siguiente',
    prevBtnText: 'Anterior',
    doneBtnText: 'Finalizar',
    onPopoverRender: (popover, opts) =>
      renderPopover(run, instance, popover, opts.state.activeIndex ?? 0),
    onPopoverPositioned: (popover) => popover.nextButton.focus({ preventScroll: true }),
    onNextClick: () => track(run, move(run, instance, 1)),
    onPrevClick: () => track(run, move(run, instance, -1)),
    onDestroyed: () => {
      run.disarm?.();
      run.disarm = null;
      useTourPreviewStore.getState().hide();
      if (activeRun === run) {
        activeRun = null;
      }
      run.liveRegion?.remove();
      run.liveRegion = null;
      if (run.openedMenu) {
        run.openedMenu = false;
        useSidebarStore.getState().close();
      }
      restoreFocus(run);
    },
  });
  run.driver = instance;
  return instance;
}

/**
 * Único punto de entrada para iniciar un tour. El tour activo se registra de forma síncrona antes de
 * cualquier espera: mientras haya uno, las llamadas adicionales se ignoran (N llamadores → un solo
 * tour). Devuelve `true` si inició uno.
 */
export function startTour(
  steps: readonly ResolvedTourStep[],
  options: StartTourOptions = {},
): boolean {
  if (activeRun || steps.length === 0) {
    return false;
  }

  const run: TourRun = {
    steps,
    options,
    liveRegion: null,
    returnFocus: null,
    driver: null,
    openedMenu: false,
    isPreparing: false,
    pending: null,
    disarm: null,
  };
  activeRun = run;

  const startIndex = Math.min(Math.max(options.startIndex ?? 0, 0), steps.length - 1);
  const first = steps[startIndex];
  if (first && (first.target.kind === 'nav' || first.target.kind === 'page')) {
    run.isPreparing = true;
    track(
      run,
      prepareStep(run, first).then(() => {
        run.isPreparing = false;
        if (activeRun === run) {
          createDriver(run).drive(startIndex);
        } else {
          useTourPreviewStore.getState().hide();
        }
      }),
    );
  } else {
    createDriver(run).drive(startIndex);
  }
  return true;
}

export function isTourRunning(): boolean {
  return activeRun !== null;
}

/** Inyecta una fábrica de Driver en pruebas sin contaminar otros archivos bajo `isolate: false`. */
export function setDriverFactoryForTests(factory: typeof driver | null): void {
  driverFactory = factory ?? driver;
}

/** Espera la preparación de paso en curso (si la hay); solo para pruebas. */
export function settleTourForTests(): Promise<void> {
  return activeRun?.pending ?? Promise.resolve();
}

/** Reinicia el tour activo; solo para pruebas. */
export function resetTourForTests(): void {
  const run = activeRun;
  activeRun = null;
  run?.disarm?.();
  run?.driver?.destroy();
  useTourPreviewStore.getState().hide();
  document.querySelectorAll('[data-sigoa-tour-live]').forEach((node) => node.remove());
}
