import { act, render } from '@testing-library/react';
import type { Config, Driver } from 'driver.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLOW_TOURS } from '../content/flow-tours';
import { TOUR_PREVIEWS, type TourPreviewId } from '../content/tour-previews';
import type { FlowTourStep } from '../content/types';
import type { ResolvedTourStep } from '../lib/build-role-tour';
import {
  ABSENT_GRACE_FRAMES,
  BUTTON_GRACE_FRAMES,
  resetTourForTests,
  setDriverFactoryForTests,
  startTour,
} from '../lib/tour-runner';
import { resetTourPreviewForTests } from '../stores/tour-preview.store';
import { TourPreviewSlot } from './tour-preview-slot';

/**
 * Regresión transversal (HU-095, T-095-38): recorre con el ejecutor real y fotogramas simulados cada
 * paso de flujo con vista de ejemplo (F1, F3, F4 y F5) sobre el lugar de su estado vacío.
 */
const FLOW_IDS = ['F1', 'F3', 'F4', 'F5'] as const;
const EMPTY_TEXT = 'Estado vacío de la pantalla';
/** Tope de fotogramas de una transición sin carga: espera corta del elemento + gracia de botones + margen. */
const TRANSITION_FRAME_CAP = ABSENT_GRACE_FRAMES + BUTTON_GRACE_FRAMES + 6;

const setSteps = vi.fn();
const moveTo = vi.fn();
const updatePopover = vi.fn();
let activeIndex = 0;
let config: Config = {};
const driverFactory = vi.fn((nextConfig: Config = {}) => {
  config = nextConfig;
  return {
    drive: vi.fn(),
    destroy: vi.fn(),
    setSteps,
    moveTo,
    updatePopover,
    getActiveIndex: () => activeIndex,
  } as unknown as Driver;
});

let frameQueue: FrameRequestCallback[] = [];
let rafSpy: ReturnType<typeof vi.spyOn>;
const rectSpy: Array<ReturnType<typeof vi.spyOn>> = [];

function flushFrame(): void {
  const queued = frameQueue;
  frameQueue = [];
  queued.forEach((callback) => callback(0));
}

/** Avanza fotogramas de uno en uno hasta cumplir la condición; devuelve cuántos hicieron falta. */
async function pumpUntil(condition: () => boolean, max: number): Promise<number> {
  for (let frames = 0; frames < max; frames += 1) {
    await act(async () => {
      for (let turn = 0; turn < 8; turn += 1) {
        await Promise.resolve();
      }
    });
    if (condition()) {
      return frames;
    }
    await act(async () => {
      flushFrame();
    });
  }
  return max;
}

function clickNext(): void {
  (config.onNextClick as unknown as (...args: unknown[]) => void)(undefined, {}, {});
}

function toResolved(step: FlowTourStep): ResolvedTourStep {
  return {
    id: step.id,
    title: step.title,
    text: step.text,
    needs: [],
    target: step.anchor ? { kind: 'page', anchor: step.anchor } : { kind: 'center' },
    ...(step.container ? { container: step.container } : {}),
    ...(step.preview ? { preview: step.preview } : {}),
    ...(step.emptyText ? { emptyText: step.emptyText } : {}),
  };
}

function sliceProps(id: TourPreviewId) {
  const items = TOUR_PREVIEWS[id].items.map((key) => ({ key, label: key }));
  return TOUR_PREVIEWS[id].shape === 'columns' ? { columns: items } : { actions: items };
}

function addRealAnchor(anchor: string): HTMLElement {
  const node = document.createElement('div');
  node.setAttribute('data-tour', `page:${anchor}`);
  document.querySelector('main')?.appendChild(node);
  return node;
}

function previewNode(): Element | null {
  return document.querySelector('[data-tour-preview]');
}

beforeEach(() => {
  frameQueue = [];
  activeIndex = 0;
  for (const mock of [setSteps, moveTo, updatePopover, driverFactory]) {
    mock.mockClear();
  }
  rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frameQueue.push(callback);
    return frameQueue.length;
  });
  // jsdom no calcula geometría: todo elemento cuenta como visible y con tamaño.
  rectSpy.push(
    vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([{}] as unknown as DOMRectList),
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      right: 200,
      top: 20,
      width: 190,
      height: 30,
    } as DOMRect),
  );
  setDriverFactoryForTests(driverFactory);
});

afterEach(() => {
  resetTourForTests();
  resetTourPreviewForTests();
  setDriverFactoryForTests(null);
  rafSpy.mockRestore();
  rectSpy.splice(0).forEach((spy) => spy.mockRestore());
  document.body.innerHTML = '';
});

describe.each(FLOW_IDS)('example previews of flow %s (HU-095, T-095-38)', (flowId) => {
  const flow = FLOW_TOURS.find((candidate) => candidate.id === flowId);
  const previewSteps = (flow?.steps ?? []).filter((step) => step.preview && step.anchor);
  const previewId = previewSteps[0]?.preview?.id as TourPreviewId;

  function mountScreen(): void {
    render(
      <main>
        <TourPreviewSlot id={previewId} {...sliceProps(previewId)}>
          <p>{EMPTY_TEXT}</p>
        </TourPreviewSlot>
      </main>,
    );
  }

  async function goTo(index: number): Promise<number> {
    moveTo.mockClear();
    clickNext();
    const frames = await pumpUntil(() => moveTo.mock.calls.length > 0, 60);
    activeIndex = index;
    return frames;
  }

  function startOnFirstExample(steps: readonly ResolvedTourStep[]): void {
    startTour([
      { id: 'welcome', title: 'w', text: 'w', needs: [], target: { kind: 'center' } },
      ...steps,
    ]);
  }

  it('has at least one step with an example', () => {
    expect(previewSteps.length).toBeGreaterThan(0);
  });

  it('each flow step with an example occupies the place of the empty state', async () => {
    mountScreen();
    expect(document.body.textContent).toContain(EMPTY_TEXT);
    startOnFirstExample(previewSteps.map(toResolved));

    for (const [position] of previewSteps.entries()) {
      await goTo(position + 1);
      expect(previewNode()).not.toBeNull();
      expect(document.body.textContent).not.toContain(EMPTY_TEXT);
      const driven = setSteps.mock.calls.at(-1)?.[0][position + 1] as {
        element?: Element;
        popover: { description: string };
      };
      // El elemento es la vista completa (la contiene) o un encabezado o botón dentro de ella.
      const inPreview =
        driven.element?.closest('[data-tour-preview]') ??
        driven.element?.querySelector('[data-tour-preview]');
      expect(inPreview).toBeTruthy();
      expect(driven.popover.description).toBe(
        previewSteps[position]?.emptyText ?? previewSteps[position]?.text,
      );
    }
  });

  it('no example appears with real records', async () => {
    mountScreen();
    for (const step of previewSteps) {
      addRealAnchor(step.container ?? step.anchor ?? '');
    }
    startOnFirstExample(previewSteps.map(toResolved));

    for (const [position, step] of previewSteps.entries()) {
      await goTo(position + 1);
      expect(previewNode()).toBeNull();
      expect(document.body.textContent).toContain(EMPTY_TEXT);
      const driven = setSteps.mock.calls.at(-1)?.[0][position + 1] as { element?: Element };
      expect(driven.element?.getAttribute('data-tour')).toBe(
        `page:${step.container ?? step.anchor}`,
      );
    }
  });

  it('a transition does not exceed the frame cap', async () => {
    mountScreen();
    startOnFirstExample(previewSteps.map(toResolved));

    for (const [position] of previewSteps.entries()) {
      const frames = await goTo(position + 1);
      expect(frames).toBeLessThanOrEqual(TRANSITION_FRAME_CAP);
    }
  });

  it('the example is not remounted between consecutive steps', async () => {
    mountScreen();
    startOnFirstExample(previewSteps.map(toResolved));

    await goTo(1);
    const first = previewNode();
    expect(first).not.toBeNull();
    for (let position = 1; position < previewSteps.length; position += 1) {
      await goTo(position + 1);
      expect(previewNode()).toBe(first);
    }
  });

  it('the example unmounts when the tour closes', async () => {
    mountScreen();
    startOnFirstExample(previewSteps.map(toResolved));
    await goTo(1);
    expect(previewNode()).not.toBeNull();

    await act(async () => {
      (config.onDestroyed as unknown as () => void)();
    });

    expect(previewNode()).toBeNull();
    expect(document.body.textContent).toContain(EMPTY_TEXT);
  });
});
