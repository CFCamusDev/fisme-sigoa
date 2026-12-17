import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Config, Driver } from 'driver.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sidebar } from '@/components/layout/sidebar';
import { useSidebarStore } from '@/stores/sidebar.store';
import { openAllNavGroups } from '@/test/nav-helpers';
import { renderWithProviders } from '@/test/render';
import {
  resetTourForTests,
  setDriverFactoryForTests,
  settleTourForTests,
} from '../lib/tour-runner';
import { HelpMenu } from './help-menu';

type Grant = { code: string; scope: 'GLOBAL' | 'OWN' };

const DIRECTOR: readonly Grant[] = [
  { code: 'reporte.ver', scope: 'OWN' },
  { code: 'resultado.ver', scope: 'GLOBAL' },
  { code: 'plan_mejora.ver', scope: 'GLOBAL' },
  { code: 'documento.descargar', scope: 'GLOBAL' },
  { code: 'academico.ver', scope: 'GLOBAL' },
];
const MEMBER: readonly Grant[] = [
  { code: 'sesion.editar', scope: 'GLOBAL' },
  { code: 'sesion.ver', scope: 'GLOBAL' },
  { code: 'constituyente.ver', scope: 'GLOBAL' },
  { code: 'ejecucion.ver', scope: 'GLOBAL' },
  { code: 'resultado.ver', scope: 'GLOBAL' },
  { code: 'plan_mejora.ver', scope: 'GLOBAL' },
  { code: 'academico.ver', scope: 'GLOBAL' },
];
const ADMINISTRATOR: readonly Grant[] = [
  { code: 'parametro.editar', scope: 'GLOBAL' },
  { code: 'parametro.ver', scope: 'GLOBAL' },
  { code: 'usuario.ver', scope: 'GLOBAL' },
  { code: 'academico.ver', scope: 'GLOBAL' },
  { code: 'backup.descargar', scope: 'GLOBAL' },
];
const TEACHER: readonly Grant[] = [
  { code: 'instrumento.editar', scope: 'OWN' },
  { code: 'academico.ver', scope: 'OWN' },
  { code: 'reporte.ver', scope: 'OWN' },
  { code: 'plan_mejora.ver', scope: 'GLOBAL' },
  { code: 'catalogo.ver', scope: 'GLOBAL' },
];

const drive = vi.fn();
const moveTo = vi.fn();
const setSteps = vi.fn();
let config: Config = {};
const driverFactory = vi.fn((next: Config = {}) => {
  config = next;
  return {
    drive,
    destroy: vi.fn(),
    moveTo,
    setSteps,
    updatePopover: vi.fn(),
    getActiveIndex: () => 0,
  } as unknown as Driver;
});

let frameQueue: FrameRequestCallback[] = [];
const originalMatchMedia = window.matchMedia;

function Shell() {
  const isOpen = useSidebarStore((state) => state.mobileOpen);
  return (
    <>
      <HelpMenu />
      <Sidebar isOpen={isOpen} onClose={() => useSidebarStore.getState().close()} />
    </>
  );
}

function stepTitles(): string[] {
  return (config.steps ?? []).map((step) => step.popover?.title ?? '');
}

async function startFromMenu(grants: readonly Grant[]) {
  const user = userEvent.setup();
  renderWithProviders(<Shell />, { permissions: grants });
  await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
  const item = await screen.findByRole('menuitem', { name: 'Ver tour' });
  await waitFor(() => expect(item).not.toHaveAttribute('data-disabled'));
  await user.click(item);
  await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
}

function clickNext(): void {
  (config.onNextClick as unknown as (...args: unknown[]) => void)(undefined, {}, {});
}

beforeEach(() => {
  [drive, moveTo, setSteps, driverFactory].forEach((mock) => mock.mockClear());
  frameQueue = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frameQueue.push(callback);
    return frameQueue.length;
  });
  // jsdom no calcula diseño: solo los anclajes del tour se consideran visibles.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (
    this: HTMLElement,
  ) {
    return (this.hasAttribute('data-tour') ? [{}] : []) as unknown as DOMRectList;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 10, right: 200, top: 20 }) as DOMRect,
  );
  setDriverFactoryForTests(driverFactory);
  openAllNavGroups();
});

afterEach(() => {
  resetTourForTests();
  setDriverFactoryForTests(null);
  vi.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
});

describe('role tours in the app (HU-095)', () => {
  it('gives Director and Member different tours', async () => {
    await startFromMenu(DIRECTOR);
    const director = stepTitles();
    resetTourForTests();
    drive.mockClear();
    document.body.innerHTML = '';

    await startFromMenu(MEMBER);
    const member = stepTitles();

    expect(director[0]).toBe('Tu rol: seguir el avance');
    expect(member[0]).toBe('Tu rol: preparar');
    expect(director).not.toEqual(member);
  });

  it('hides My courses for non-teachers even when the menu shows it', async () => {
    await startFromMenu(DIRECTOR);

    expect(screen.getByRole('link', { name: 'Mis cursos' })).toBeInTheDocument();
    expect(stepTitles()).not.toContain('Mis cursos');
  });

  it('shows My courses to a teacher with own-scope instruments', async () => {
    await startFromMenu(TEACHER);

    expect(stepTitles()).toContain('Mis cursos');
  });

  it('keeps at most eight steps', async () => {
    await startFromMenu(ADMINISTRATOR);

    const titles = stepTitles();
    expect(titles.length).toBeGreaterThan(1);
    expect(titles.length).toBeLessThanOrEqual(8);
  });

  it('highlights the exact nav link, not the whole sidebar', async () => {
    await startFromMenu(DIRECTOR);

    const index = stepTitles().indexOf('Panel de seguimiento');
    expect(index).toBeGreaterThan(0);
    const element = config.steps?.[index]?.element as HTMLElement;
    expect(element).toBe(document.querySelector('[data-tour="nav:/dashboard"]'));
    expect(element).not.toBe(document.querySelector('[data-tour="sidebar"]'));
  });

  it('opens the mobile menu and the group before highlighting', async () => {
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('max-width: 1023px'),
      }) as MediaQueryList) as typeof window.matchMedia;
    localStorage.clear();
    await startFromMenu(DIRECTOR);

    expect(useSidebarStore.getState().mobileOpen).toBe(false);
    clickNext();

    expect(useSidebarStore.getState().mobileOpen).toBe(true);
    expect(moveTo).not.toHaveBeenCalled();

    const flush = async () => {
      for (let turn = 0; turn < 20; turn += 1) {
        const queued = frameQueue;
        frameQueue = [];
        act(() => queued.forEach((callback) => callback(0)));
        await Promise.resolve();
      }
    };
    await flush();
    await act(async () => {
      await settleTourForTests();
    });

    expect(moveTo).toHaveBeenCalledWith(1);
    const target = (setSteps.mock.calls[0]?.[0] as { element?: Element }[])[1]?.element;
    expect(target).toBe(document.querySelector('[data-tour="nav:/dashboard"]'));
    expect(screen.getByRole('button', { name: 'Gestión de calidad' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});
