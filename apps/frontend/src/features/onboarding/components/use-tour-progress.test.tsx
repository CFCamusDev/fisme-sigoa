import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Config, Driver, PopoverDOM } from 'driver.js';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { useTour } from '../hooks/use-tour';
import { resetTourForTests, setDriverFactoryForTests } from '../lib/tour-runner';

const URL = 'http://localhost:3000/me/onboarding-progress';
const PRESIDENT_GRANTS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'comite.ver', scope: 'GLOBAL' },
  { code: 'catalogo.ver', scope: 'GLOBAL' },
  { code: 'catalogo.editar', scope: 'GLOBAL' },
  { code: 'ejecucion.ver', scope: 'GLOBAL' },
  { code: 'ejecucion.crear', scope: 'GLOBAL' },
] as const;

const drive = vi.fn();
const destroy = vi.fn();
let config: Config = {};

beforeEach(() => {
  drive.mockClear();
  destroy.mockClear();
  config = {};
  setDriverFactoryForTests(((received: Config) => {
    config = received;
    return { drive, destroy } as unknown as Driver;
  }) as never);
});

afterEach(() => {
  resetTourForTests();
  setDriverFactoryForTests(null);
});

function Starter() {
  const { isReady, startTour } = useTour();
  return (
    <button type="button" disabled={!isReady} onClick={() => startTour()}>
      Iniciar
    </button>
  );
}

async function startTour(): Promise<void> {
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: 'Iniciar' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
}

/** Dibuja el popover de cada paso con un DOM mínimo y devuelve su texto. */
function popoverTexts(): string[] {
  const steps = config.steps ?? [];
  return steps.map((_, index) => {
    const wrapper = document.createElement('div');
    const part = (tag: 'header' | 'div' | 'footer') => {
      const node = document.createElement(tag);
      wrapper.appendChild(node);
      return node;
    };
    const popover = {
      wrapper,
      title: part('header'),
      description: part('div'),
      footer: part('footer'),
    } as unknown as PopoverDOM;
    config.onPopoverRender?.(popover, { config, state: { activeIndex: index } } as never);
    return wrapper.textContent ?? '';
  });
}

describe('useTour with the real progress (HU-095, T-095-15)', () => {
  it('shows real requirement chips in the tour', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json({
          milestones: [
            { key: 'COMMITTEE_CURRENT', done: true },
            { key: 'CATALOG_CURRENT', done: false },
          ],
        }),
      ),
    );
    renderWithProviders(<Starter />, { permissions: PRESIDENT_GRANTS });

    await startTour();

    const text = popoverTexts().join(' ');
    expect(text).toContain('Antes necesitas');
    expect(text).toContain('Comité vigente: Listo');
    expect(text).toContain('Catálogo vigente: Pendiente');
  });

  it('starts the tour without chips when the progress fails', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Error' } }, { status: 500 }),
      ),
    );
    renderWithProviders(<Starter />, { permissions: PRESIDENT_GRANTS });

    await startTour();

    expect((config.steps ?? []).length).toBeGreaterThan(0);
    expect(popoverTexts().join(' ')).not.toContain('Antes necesitas');
  });

  it('waits for the held progress before enabling the tour', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(URL, async () => {
        await gate;
        return HttpResponse.json({ milestones: [] });
      }),
    );
    renderWithProviders(<Starter />, { permissions: PRESIDENT_GRANTS });

    expect(await screen.findByRole('button', { name: 'Iniciar' })).toBeDisabled();
    release();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Iniciar' })).toBeEnabled());
  });
});
