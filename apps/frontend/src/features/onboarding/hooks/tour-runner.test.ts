import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, Driver } from 'driver.js';
import { resetSidebarForTests, useSidebarStore } from '@/stores/sidebar.store';
import { resetTourPreviewForTests, useTourPreviewStore } from '../stores/tour-preview.store';
import type { ResolvedTourStep } from '../lib/build-role-tour';
import {
  ABSENT_GRACE_FRAMES,
  BUTTON_GRACE_FRAMES,
  isTourRunning,
  MAX_BUSY_FRAMES,
  MAX_PREPARE_FRAMES,
  resetTourForTests,
  setDriverFactoryForTests,
  settleTourForTests,
  startTour,
} from '../lib/tour-runner';

const drive = vi.fn();
const destroy = vi.fn();
const setSteps = vi.fn();
const moveTo = vi.fn();
const updatePopover = vi.fn();
let activeIndex = 0;
let config: Config = {};
const driverFactory = vi.fn((nextConfig: Config = {}) => {
  config = nextConfig;
  return {
    drive,
    destroy,
    setSteps,
    moveTo,
    updatePopover,
    getActiveIndex: () => activeIndex,
  } as unknown as Driver;
});

const step = (id: string, target: ResolvedTourStep['target'] = { kind: 'center' }) =>
  ({ id, target, title: id, text: id, needs: [] }) satisfies ResolvedTourStep;

const centered = [step('welcome'), step('sidebar-link', { kind: 'nav', href: '/mis-cursos' })];

let frameQueue: FrameRequestCallback[] = [];
let rafSpy: ReturnType<typeof vi.spyOn>;
const originalMatchMedia = window.matchMedia;

function mockMedia(matching: readonly string[]): void {
  window.matchMedia = ((query: string) =>
    ({
      matches: matching.some((fragment) => query.includes(fragment)),
    }) as MediaQueryList) as typeof window.matchMedia;
}

/** Ejecuta los fotogramas pendientes (controlados por la prueba, sin temporizadores). */
function flushFrame(): void {
  const queued = frameQueue;
  frameQueue = [];
  queued.forEach((callback) => callback(0));
}

async function settle(): Promise<void> {
  const done = { value: false };
  void settleTourForTests().then(() => {
    done.value = true;
  });
  for (let turn = 0; turn < 2 * MAX_PREPARE_FRAMES + 10 && !done.value; turn += 1) {
    flushFrame();
    await Promise.resolve();
    await Promise.resolve();
  }
  expect(done.value).toBe(true);
}

function addVisibleLink(href: string): HTMLElement {
  const link = document.createElement('a');
  link.setAttribute('data-tour', `nav:${href}`);
  link.getClientRects = () => [{}] as unknown as DOMRectList;
  link.getBoundingClientRect = () => ({ left: 10, right: 200, top: 20 }) as DOMRect;
  document.body.appendChild(link);
  return link;
}

function clickNext(): void {
  (config.onNextClick as unknown as (...args: unknown[]) => void)(undefined, {}, {});
}

beforeEach(() => {
  for (const mock of [drive, destroy, setSteps, moveTo, updatePopover, driverFactory]) {
    mock.mockClear();
  }
  activeIndex = 0;
  frameQueue = [];
  rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frameQueue.push(callback);
    return frameQueue.length;
  });
  mockMedia([]);
  setDriverFactoryForTests(driverFactory);
});

afterEach(() => {
  resetTourForTests();
  resetTourPreviewForTests();
  setDriverFactoryForTests(null);
  resetSidebarForTests();
  rafSpy.mockRestore();
  window.matchMedia = originalMatchMedia;
  document.body.innerHTML = '';
});

describe('tour runner', () => {
  it('starts exactly one tour for N concurrent callers', () => {
    for (let round = 0; round < 5; round += 1) {
      resetTourForTests();
      driverFactory.mockClear();
      drive.mockClear();

      const results = Array.from({ length: 10 }, () => startTour(centered));

      expect(results.filter(Boolean)).toHaveLength(1);
      expect(driverFactory).toHaveBeenCalledTimes(1);
      expect(drive).toHaveBeenCalledTimes(1);
    }
  });

  it('allows a new tour after the previous one is destroyed', () => {
    expect(startTour(centered)).toBe(true);
    expect(isTourRunning()).toBe(true);

    (config.onDestroyed as unknown as () => void)();

    expect(isTourRunning()).toBe(false);
    expect(startTour(centered)).toBe(true);
  });

  it('does not start a tour without steps', () => {
    expect(startTour([])).toBe(false);
    expect(driverFactory).not.toHaveBeenCalled();
  });

  it('centers a step when its element is missing', async () => {
    startTour(centered);
    clickNext();
    await settle();

    expect(moveTo).toHaveBeenCalledWith(1);
    const nextSteps = setSteps.mock.calls[0]?.[0] as { element?: unknown }[];
    expect(nextSteps[1]?.element).toBeUndefined();
  });

  it('opens the mobile menu and group before highlighting', async () => {
    mockMedia(['max-width: 1023px']);
    startTour(centered);
    clickNext();

    // La preparación abre el menú y pide desplegar el grupo antes de mover el resalte.
    expect(useSidebarStore.getState().mobileOpen).toBe(true);
    expect(useSidebarStore.getState().groupRequest?.groupId).toBe('academico');
    expect(moveTo).not.toHaveBeenCalled();

    const link = addVisibleLink('/mis-cursos');
    await settle();

    expect(moveTo).toHaveBeenCalledWith(1);
    const nextSteps = setSteps.mock.calls[0]?.[0] as { element?: unknown }[];
    expect(nextSteps[1]?.element).toBe(link);
  });

  it('does not open the menu on wide screens when the link is already visible', async () => {
    addVisibleLink('/mis-cursos');
    startTour(centered);
    clickNext();
    await settle();

    expect(useSidebarStore.getState().mobileOpen).toBe(false);
    expect(useSidebarStore.getState().groupRequest).toBeNull();
    expect(moveTo).toHaveBeenCalledWith(1);
  });

  it('disables animation under reduced motion', () => {
    mockMedia(['prefers-reduced-motion']);
    startTour(centered);
    expect(config.animate).toBe(false);
    expect(config.smoothScroll).toBe(false);

    resetTourForTests();
    mockMedia([]);
    startTour(centered);
    expect(config.animate).toBe(true);
    expect(config.smoothScroll).toBe(true);
    expect(config.stagePadding).toBe(6);
    expect(config.stageRadius).toBe(8);
  });

  it('closes the menu it opened on destroy but not one the user opened', () => {
    mockMedia(['max-width: 1023px']);
    startTour(centered);
    clickNext();
    expect(useSidebarStore.getState().mobileOpen).toBe(true);
    (config.onDestroyed as unknown as () => void)();
    expect(useSidebarStore.getState().mobileOpen).toBe(false);

    useSidebarStore.getState().open();
    startTour(centered);
    clickNext();
    (config.onDestroyed as unknown as () => void)();
    expect(useSidebarStore.getState().mobileOpen).toBe(true);
  });

  it('ignores next clicks while preparing', async () => {
    mockMedia(['max-width: 1023px']);
    startTour(centered);
    clickNext();
    clickNext();
    clickNext();

    addVisibleLink('/mis-cursos');
    await settle();

    expect(setSteps).toHaveBeenCalledTimes(1);
    expect(moveTo).toHaveBeenCalledTimes(1);
  });

  it('finishes the tour when next is pressed on the last step', async () => {
    startTour(centered);
    activeIndex = 1;
    clickNext();
    await settle();

    expect(destroy).toHaveBeenCalledTimes(1);
    expect(moveTo).not.toHaveBeenCalled();
  });

  it('announces each step in an aria-live region and removes it at the end', () => {
    startTour(centered);
    const wrapper = document.createElement('div');
    const parts = ['title', 'description', 'footer'].map(() => document.createElement('div'));
    wrapper.append(...parts);
    const dom = {
      wrapper,
      title: parts[0],
      description: parts[1],
      footer: parts[2],
      nextButton: document.createElement('button'),
    };
    (config.onPopoverRender as unknown as (...args: unknown[]) => void)(dom, {
      state: { activeIndex: 1 },
    });

    const region = document.querySelector('[data-sigoa-tour-live][aria-live="polite"]');
    expect(region).toHaveTextContent('Paso 2 de 2: sidebar-link');

    (config.onDestroyed as unknown as () => void)();
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it('returns focus to the opener when the tour ends', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    startTour(centered);
    document.body.focus();
    (config.onDestroyed as unknown as () => void)();

    expect(document.activeElement).toBe(opener);
  });

  it('gives up waiting after the frame cap and centers the step', async () => {
    mockMedia(['max-width: 1023px']);
    startTour(centered);
    clickNext();
    await settle();

    expect(moveTo).toHaveBeenCalledWith(1);
    const nextSteps = setSteps.mock.calls[0]?.[0] as { element?: unknown }[];
    expect(nextSteps[1]?.element).toBeUndefined();
  });

  describe('go-to link on the current screen', () => {
    function renderStep(index: number): HTMLElement {
      const wrapper = document.createElement('div');
      const parts = ['title', 'description', 'footer'].map(() => document.createElement('div'));
      wrapper.append(...parts);
      const dom = {
        wrapper,
        title: parts[0],
        description: parts[1],
        footer: parts[2],
        nextButton: document.createElement('button'),
      };
      (config.onPopoverRender as unknown as (...args: unknown[]) => void)(dom, {
        state: { activeIndex: index },
      });
      return wrapper;
    }

    it.each([
      '/resultados',
      '/cursos-semestre',
      '/instrumentos-por-aprobar',
      '/mediciones-por-revisar',
    ])('hides the go-to link when the step screen is the current one (%s)', (path) => {
      startTour([step('welcome'), step('here', { kind: 'nav', href: path })], {
        currentPath: () => path,
      });

      expect(renderStep(1).querySelector('a')).toBeNull();
    });

    it('keeps the link for another screen', () => {
      startTour([step('welcome'), step('there', { kind: 'nav', href: '/resultados' })], {
        currentPath: () => '/mis-cursos',
      });

      expect(renderStep(1).querySelector('a')).toHaveTextContent('Ir a Resultados por AG');
    });
  });
});

describe('highlighted button that navigates (T-095-31)', () => {
  function addLink(id: string): HTMLAnchorElement {
    const link = document.createElement('a');
    link.setAttribute('data-tour', `page:${id}`);
    link.getClientRects = () => [{}] as unknown as DOMRectList;
    link.getBoundingClientRect = () =>
      ({ left: 10, right: 200, top: 20, width: 190, height: 30 }) as DOMRect;
    // Sin navegación real en jsdom: el clic solo se observa.
    link.addEventListener('click', (event) => event.preventDefault());
    document.body.appendChild(link);
    return link;
  }

  const opening = (): ResolvedTourStep => ({
    ...step('opens', { kind: 'page', anchor: 'my-courses-instruments-button' }),
    opensNext: true,
  });

  /** Dibuja el popover del paso activo, como hace Driver al resaltarlo. */
  function renderStep(index: number): void {
    const popover = {
      wrapper: document.createElement('div'),
      title: document.createElement('div'),
      description: document.createElement('div'),
      footer: document.createElement('div'),
      footerButtons: document.createElement('div'),
      previousButton: document.createElement('button'),
      nextButton: document.createElement('button'),
      closeButton: document.createElement('button'),
      progress: document.createElement('span'),
      arrow: document.createElement('div'),
    };
    (config.onPopoverRender as unknown as (...args: unknown[]) => void)(popover, {
      state: { activeIndex: index },
    });
  }

  it('advances the resume when the highlighted button is clicked', async () => {
    const link = addLink('my-courses-instruments-button');
    const onAdvance = vi.fn();
    startTour([opening(), step('next')], { onAdvance });
    await settle();
    renderStep(0);

    link.click();

    expect(onAdvance).toHaveBeenCalledExactlyOnceWith(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('does not listen without an element', async () => {
    const onAdvance = vi.fn();
    startTour([opening(), step('next')], { onAdvance });
    await settle();
    renderStep(0);

    expect(document.querySelector('[data-tour]')).toBeNull();
    expect(onAdvance).not.toHaveBeenCalled();
    expect(destroy).not.toHaveBeenCalled();
  });

  it.each([1, 2, 3, 4, 5])('saves the resume once on a double click (round %i)', async () => {
    resetTourForTests();
    document.body.innerHTML = '';
    const link = addLink('my-courses-instruments-button');
    const onAdvance = vi.fn();
    startTour([opening(), step('next')], { onAdvance });
    await settle();
    renderStep(0);

    link.click();
    link.click();

    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('removes the listener when the step changes', async () => {
    const link = addLink('my-courses-instruments-button');
    const onAdvance = vi.fn();
    startTour([opening(), step('next')], { onAdvance });
    await settle();
    renderStep(0);
    renderStep(1);

    link.click();

    expect(onAdvance).not.toHaveBeenCalled();
  });

  it('removes the listener when the tour ends', async () => {
    const link = addLink('my-courses-instruments-button');
    const onAdvance = vi.fn();
    startTour([opening(), step('next')], { onAdvance });
    await settle();
    renderStep(0);

    (config.onDestroyed as unknown as () => void)();
    link.click();

    expect(onAdvance).not.toHaveBeenCalled();
  });
});

describe('example previews for steps without data (T-095-33)', () => {
  const REAL = 'sessions-survey-button';
  const PREVIEW = 'preview-row-actions-sessions';

  function addAnchor(id: string): HTMLElement {
    const node = document.createElement('div');
    node.setAttribute('data-tour', `page:${id}`);
    node.getClientRects = () => [{}] as unknown as DOMRectList;
    node.getBoundingClientRect = () =>
      ({ left: 10, right: 200, top: 20, width: 190, height: 30 }) as DOMRect;
    document.body.appendChild(node);
    return node;
  }

  const withPreview = (id: string): ResolvedTourStep => ({
    ...step(id, { kind: 'page', anchor: REAL }),
    text: 'Con datos.',
    emptyText: 'Sin datos.',
    preview: { id: 'row-actions-sessions' },
  });

  /** Como `TourPreviewSlot`: dibuja el ancla de la vista previa solo mientras el store la pide. */
  function mountSlot(): () => void {
    let node: HTMLElement | null = null;
    return useTourPreviewStore.subscribe((state) => {
      if (state.activePreview === 'row-actions-sessions' && !node) {
        node = addAnchor(PREVIEW);
      } else if (state.activePreview === null && node) {
        node.remove();
        node = null;
      }
    });
  }

  it('shows the preview when the real element is missing and anchors the step to it', async () => {
    const unsubscribe = mountSlot();
    startTour([step('welcome'), withPreview('open')]);
    clickNext();
    await settle();

    const driven = setSteps.mock.calls.at(-1)?.[0][1] as {
      element?: Element;
      popover: { description: string };
    };
    expect(useTourPreviewStore.getState().activePreview).toBe('row-actions-sessions');
    expect(driven.element?.getAttribute('data-tour')).toBe(`page:${PREVIEW}`);
    expect(driven.popover.description).toBe('Sin datos.');
    unsubscribe();
  });

  it('anchors to the real element and never shows the preview when it exists', async () => {
    const real = addAnchor(REAL);
    const unsubscribe = mountSlot();
    startTour([step('welcome'), withPreview('open')]);
    clickNext();
    await settle();

    const driven = setSteps.mock.calls.at(-1)?.[0][1] as {
      element?: Element;
      popover: { description: string };
    };
    expect(useTourPreviewStore.getState().activePreview).toBeNull();
    expect(driven.element).toBe(real);
    expect(driven.popover.description).toBe('Con datos.');
    unsubscribe();
  });

  it('hides the preview on step change, finish and destroy', async () => {
    const unsubscribe = mountSlot();
    startTour([step('welcome'), withPreview('open'), step('last')]);
    clickNext();
    await settle();
    expect(useTourPreviewStore.getState().activePreview).toBe('row-actions-sessions');

    activeIndex = 1;
    clickNext();
    await settle();
    expect(useTourPreviewStore.getState().activePreview).toBeNull();

    useTourPreviewStore.getState().show('row-actions-sessions');
    (config.onDestroyed as unknown as () => void)();
    expect(useTourPreviewStore.getState().activePreview).toBeNull();
    unsubscribe();
  });

  it('centers the step when neither element appears', async () => {
    startTour([step('welcome'), withPreview('open')]);
    clickNext();
    await settle();

    const driven = setSteps.mock.calls.at(-1)?.[0][1] as {
      element?: Element;
      popover: { description: string };
    };
    expect(driven.element).toBeUndefined();
    expect(driven.popover.description).toBe('Con datos.');
  });

  it.each([1, 2, 3, 4, 5])(
    'shows the preview once and hides it when the tour is destroyed during the wait (round %i)',
    async () => {
      resetTourForTests();
      resetTourPreviewForTests();
      const unsubscribe = mountSlot();
      startTour([step('welcome'), withPreview('open')]);
      clickNext();
      // Mientras espera la vista previa, el recorrido se destruye.
      for (let turn = 0; turn < MAX_PREPARE_FRAMES + 2; turn += 1) {
        flushFrame();
        await Promise.resolve();
        await Promise.resolve();
      }
      expect(useTourPreviewStore.getState().activePreview).toBe('row-actions-sessions');
      (config.onDestroyed as unknown as () => void)();
      resetTourForTests();
      await settle();

      expect(useTourPreviewStore.getState().activePreview).toBeNull();
      expect(document.querySelectorAll(`[data-tour="page:${PREVIEW}"]`)).toHaveLength(0);
      unsubscribe();
    },
  );

  it('ignores next clicks while the preview is being shown', async () => {
    const unsubscribe = mountSlot();
    startTour([step('welcome'), withPreview('open'), step('last')]);
    clickNext();
    clickNext();
    clickNext();
    // Los clics repetidos reemplazan la promesa pendiente: se avanzan los fotogramas hasta el final.
    for (let turn = 0; turn < 2 * MAX_PREPARE_FRAMES + 10; turn += 1) {
      flushFrame();
      await Promise.resolve();
      await Promise.resolve();
    }
    await settle();

    expect(moveTo).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe('transitions without delay (T-095-34)', () => {
  function addAnchor(id: string): HTMLElement {
    const node = document.createElement('div');
    node.setAttribute('data-tour', `page:${id}`);
    node.getClientRects = () => [{}] as unknown as DOMRectList;
    node.getBoundingClientRect = () =>
      ({ left: 10, right: 200, top: 20, width: 190, height: 30 }) as DOMRect;
    document.body.appendChild(node);
    return node;
  }

  const pageStep = (id: string, anchor: 'sessions-list' | 'results-list' = 'sessions-list') =>
    step(id, { kind: 'page', anchor });

  /** Avanza fotogramas de uno en uno hasta que se cumpla la condición; devuelve cuántos hicieron falta. */
  async function pumpUntil(condition: () => boolean, max: number): Promise<number> {
    for (let frames = 0; frames < max; frames += 1) {
      await flushMicrotasks();
      if (condition()) {
        return frames;
      }
      flushFrame();
    }
    await flushMicrotasks();
    return max;
  }

  async function flushMicrotasks(): Promise<void> {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
    }
  }

  function addBusyScreen(): void {
    const main = document.createElement('main');
    const loading = document.createElement('p');
    loading.setAttribute('aria-busy', 'true');
    main.appendChild(loading);
    document.body.appendChild(main);
  }

  it('gives up after three frames when the element is absent and the screen is not busy', async () => {
    startTour([step('welcome'), pageStep('missing')]);
    clickNext();

    const frames = await pumpUntil(() => moveTo.mock.calls.length > 0, 20);

    expect(moveTo).toHaveBeenCalledWith(1);
    expect(frames).toBeLessThanOrEqual(ABSENT_GRACE_FRAMES + BUTTON_GRACE_FRAMES);
    expect(setSteps.mock.calls.at(-1)?.[0][1].element).toBeUndefined();
  });

  it('waits up to thirty frames while the screen is busy', async () => {
    addBusyScreen();
    startTour([step('welcome'), pageStep('loading')]);
    clickNext();

    const early = await pumpUntil(() => moveTo.mock.calls.length > 0, ABSENT_GRACE_FRAMES + 8);
    expect(moveTo).not.toHaveBeenCalled();
    expect(early).toBe(ABSENT_GRACE_FRAMES + 8);

    const frames = await pumpUntil(() => moveTo.mock.calls.length > 0, MAX_BUSY_FRAMES + 10);
    expect(moveTo).toHaveBeenCalledWith(1);
    expect(frames).toBeLessThanOrEqual(MAX_BUSY_FRAMES);
  });

  it('highlights an element that appears while the screen is busy', async () => {
    addBusyScreen();
    startTour([step('welcome'), pageStep('loading')]);
    clickNext();
    await pumpUntil(() => false, 5);
    const anchor = addAnchor('sessions-list');

    await pumpUntil(() => moveTo.mock.calls.length > 0, 20);

    expect(setSteps.mock.calls.at(-1)?.[0][1].element).toBe(anchor);
  });

  describe('three-level anchoring (T-095-36)', () => {
    const levels = (): ResolvedTourStep => ({
      ...step('levels', { kind: 'page', anchor: 'sessions-survey-button' }),
      text: 'Con el botón.',
      emptyText: 'Sin botón.',
      container: 'sessions-list',
      preview: { id: 'row-actions-sessions' },
    });

    function mountSlot(): () => void {
      let node: HTMLElement | null = null;
      return useTourPreviewStore.subscribe((state) => {
        if (state.activePreview === 'row-actions-sessions' && !node) {
          node = addAnchor('preview-row-actions-sessions' as never);
        } else if (state.activePreview === null && node) {
          node.remove();
          node = null;
        }
      });
    }

    async function driven() {
      startTour([step('welcome'), levels()]);
      clickNext();
      await pumpUntil(() => moveTo.mock.calls.length > 0, 30);
      return setSteps.mock.calls.at(-1)?.[0][1] as {
        element?: Element;
        popover: { description: string };
      };
    }

    it('anchors on the real element, then on the container, then on the preview', async () => {
      const unsubscribe = mountSlot();
      const real = addAnchor('sessions-survey-button');
      const container = addAnchor('sessions-list');
      const first = await driven();
      expect(first.element).toBe(real);
      expect(first.popover.description).toBe('Con el botón.');

      resetTourForTests();
      resetTourPreviewForTests();
      moveTo.mockClear();
      real.remove();
      const second = await driven();
      expect(second.element).toBe(container);
      expect(second.popover.description).toBe('Sin botón.');
      expect(useTourPreviewStore.getState().activePreview).toBeNull();

      resetTourForTests();
      resetTourPreviewForTests();
      moveTo.mockClear();
      container.remove();
      const third = await driven();
      expect(third.element?.getAttribute('data-tour')).toBe('page:preview-row-actions-sessions');
      expect(third.popover.description).toBe('Sin botón.');
      unsubscribe();
    });

    it('highlights the item of the step inside the preview', async () => {
      const unsubscribe = useTourPreviewStore.subscribe((state) => {
        if (state.activePreview === 'row-actions-sessions') {
          const slot = addAnchor('preview-row-actions-sessions' as never);
          for (const key of ['survey', 'minutes']) {
            const item = document.createElement('span');
            item.setAttribute('data-tour-item', key);
            slot.appendChild(item);
          }
        }
      });
      startTour([
        step('welcome'),
        {
          ...levels(),
          container: undefined,
          preview: { id: 'row-actions-sessions', item: 'minutes' },
        },
      ]);
      clickNext();
      await pumpUntil(() => moveTo.mock.calls.length > 0, 30);

      const driven = setSteps.mock.calls.at(-1)?.[0][1] as { element?: Element };
      expect(driven.element?.getAttribute('data-tour-item')).toBe('minutes');
      unsubscribe();
    });

    it('never mounts the preview next to a table with data', async () => {
      const unsubscribe = mountSlot();
      addAnchor('sessions-list');
      await driven();

      expect(useTourPreviewStore.getState().activePreview).toBeNull();
      expect(document.querySelector('[data-tour="page:preview-row-actions-sessions"]')).toBeNull();
      unsubscribe();
    });
  });

  it('keeps the 90-frame wait for menu links', async () => {
    startTour(centered);
    clickNext();

    const early = await pumpUntil(() => moveTo.mock.calls.length > 0, 40);
    expect(moveTo).not.toHaveBeenCalled();
    expect(early).toBe(40);

    await pumpUntil(() => moveTo.mock.calls.length > 0, MAX_PREPARE_FRAMES);
    expect(moveTo).toHaveBeenCalledWith(1);
  });

  it('does not disable the buttons when the step prepares within three frames', async () => {
    addAnchor('sessions-list');
    startTour([step('welcome'), pageStep('quick')]);
    clickNext();

    await pumpUntil(() => moveTo.mock.calls.length > 0, 10);

    expect(moveTo).toHaveBeenCalledWith(1);
    expect(updatePopover).not.toHaveBeenCalled();
  });

  it('disables and re-enables the buttons when it takes longer', async () => {
    addBusyScreen();
    startTour([step('welcome'), pageStep('slow')]);
    clickNext();

    await pumpUntil(() => updatePopover.mock.calls.length > 0, 20);
    expect(updatePopover).toHaveBeenCalledWith({ disableButtons: ['next', 'previous'] });
    expect(moveTo).not.toHaveBeenCalled();

    await pumpUntil(() => moveTo.mock.calls.length > 0, MAX_BUSY_FRAMES + 10);
    // El paso siguiente vuelve a dibujar el popover con los botones habilitados.
    expect(moveTo).toHaveBeenCalledWith(1);
  });

  it.each([1, 2, 3, 4, 5])(
    'ignores repeated next clicks while a step prepares (round %i)',
    async () => {
      resetTourForTests();
      moveTo.mockClear();
      addAnchor('sessions-list');
      startTour([step('welcome'), pageStep('quick'), step('last')]);
      clickNext();
      clickNext();
      clickNext();

      await pumpUntil(() => moveTo.mock.calls.length > 0, 10);
      await pumpUntil(() => false, 5);

      expect(moveTo).toHaveBeenCalledTimes(1);
    },
  );

  it.each([1, 2, 3, 4, 5])(
    'keeps the same preview mounted between consecutive steps (round %i)',
    async () => {
      resetTourForTests();
      resetTourPreviewForTests();
      document.body.innerHTML = '';
      let mounts = 0;
      let unmounts = 0;
      let node: HTMLElement | null = null;
      const unsubscribe = useTourPreviewStore.subscribe((state) => {
        if (state.activePreview === 'row-actions-sessions' && !node) {
          mounts += 1;
          node = addAnchor('preview-row-actions-sessions' as never);
        } else if (state.activePreview === null && node) {
          unmounts += 1;
          node.remove();
          node = null;
        }
      });
      const previewStep = (id: string): ResolvedTourStep => ({
        ...step(id, { kind: 'page', anchor: 'sessions-survey-button' }),
        emptyText: 'Sin datos.',
        preview: { id: 'row-actions-sessions' },
      });
      startTour([step('welcome'), previewStep('first'), previewStep('second')]);
      clickNext();
      await pumpUntil(() => moveTo.mock.calls.length > 0, 20);
      activeIndex = 1;
      clickNext();
      await pumpUntil(() => moveTo.mock.calls.length > 1, 20);

      expect(moveTo).toHaveBeenCalledTimes(2);
      expect(mounts).toBe(1);
      expect(unmounts).toBe(0);
      unsubscribe();
    },
  );
});

describe('page targets and resume index (HU-095, D13)', () => {
  const pageStep = (id: string, anchor: 'results-list' | 'sessions-list') =>
    step(id, { kind: 'page', anchor });

  function addAnchor(id: string): HTMLElement {
    const node = document.createElement('div');
    node.setAttribute('data-tour', `page:${id}`);
    node.getClientRects = () => [{}] as unknown as DOMRectList;
    node.getBoundingClientRect = () =>
      ({ left: 10, right: 200, top: 20, width: 190, height: 30 }) as DOMRect;
    document.body.appendChild(node);
    return node;
  }

  it('highlights the page anchor when it appears', async () => {
    const anchor = addAnchor('results-list');
    startTour([step('welcome'), pageStep('here', 'results-list')]);
    clickNext();
    await settle();

    const steps = config.steps as Array<{ element?: Element }>;
    expect(steps).toBeDefined();
    expect(moveTo).toHaveBeenCalledWith(1);
    expect(setSteps.mock.calls.at(-1)?.[0][1].element).toBe(anchor);
  });

  it('centers a page step whose anchor never appears', async () => {
    startTour([step('welcome'), pageStep('missing', 'sessions-list')]);
    clickNext();
    await settle();

    expect(moveTo).toHaveBeenCalledWith(1);
    expect(setSteps.mock.calls.at(-1)?.[0][1].element).toBeUndefined();
  });

  it('ignores next clicks while a page anchor is preparing', async () => {
    startTour([step('welcome'), pageStep('slow', 'sessions-list')]);
    clickNext();
    clickNext();
    clickNext();
    addAnchor('sessions-list');
    await settle();

    expect(moveTo).toHaveBeenCalledTimes(1);
  });

  it('starts at the given step', () => {
    startTour([step('welcome'), step('second'), step('third')], { startIndex: 2 });

    expect(drive).toHaveBeenCalledWith(2);
  });

  it('closes the mobile menu opened by a previous step before a page step', async () => {
    mockMedia(['max-width: 1023px']);
    addVisibleLink('/mis-cursos');
    addAnchor('results-list');
    startTour([step('link', { kind: 'nav', href: '/mis-cursos' }), pageStep('p', 'results-list')]);
    await settle();
    expect(useSidebarStore.getState().mobileOpen).toBe(true);

    clickNext();
    await settle();

    expect(useSidebarStore.getState().mobileOpen).toBe(false);
  });
});
