import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { useTour } from '../hooks/use-tour';
import { resetTourForTests } from '../lib/tour-runner';

const startTourSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/tour-runner', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/tour-runner')>();
  return { ...original, startTour: startTourSpy };
});

const URL = 'http://localhost:3000/me/onboarding-progress';
const PRESIDENT_GRANTS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'comite.ver', scope: 'GLOBAL' },
  { code: 'catalogo.ver', scope: 'GLOBAL' },
  { code: 'catalogo.editar', scope: 'GLOBAL' },
  { code: 'ejecucion.ver', scope: 'GLOBAL' },
  { code: 'ejecucion.crear', scope: 'GLOBAL' },
] as const;

function Starter() {
  const { isReady, startTour } = useTour();
  return (
    <button type="button" disabled={!isReady} onClick={() => startTour()}>
      Iniciar
    </button>
  );
}

afterEach(() => {
  startTourSpy.mockReset();
  resetTourForTests();
});

type StartedStep = { needs: { key: string; done: boolean }[] };

async function startAndRead(): Promise<StartedStep[]> {
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: 'Iniciar' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(startTourSpy).toHaveBeenCalledTimes(1));
  return startTourSpy.mock.calls[0]?.[0] as StartedStep[];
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

    const steps = await startAndRead();

    const withNeeds = steps.flatMap((step) => step.needs);
    expect(withNeeds).toEqual(
      expect.arrayContaining([
        { key: 'COMMITTEE_CURRENT', done: true },
        { key: 'CATALOG_CURRENT', done: false },
      ]),
    );
  });

  it('starts the tour without chips when the progress fails', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Error' } }, { status: 500 }),
      ),
    );
    renderWithProviders(<Starter />, { permissions: PRESIDENT_GRANTS });

    const steps = await startAndRead();

    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((step) => step.needs.length === 0)).toBe(true);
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
