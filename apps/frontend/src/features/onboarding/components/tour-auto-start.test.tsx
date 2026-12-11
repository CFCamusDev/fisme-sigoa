import { StrictMode } from 'react';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { TOUR_CONTENT_VERSION } from '../content/version';
import * as tourRunner from '../lib/tour-runner';
import { markTourSeen } from '../lib/tour-storage';
import { TourAutoStart } from './tour-auto-start';

const DEFAULT_USER_ID = 'usr-test-default';
const GRANTS = [{ code: 'ejecucion.ver', scope: 'GLOBAL' }] as const;

const startTourMock = vi.fn<typeof tourRunner.startTour>(() => true);

beforeEach(() => {
  startTourMock.mockClear();
  vi.spyOn(tourRunner, 'startTour').mockImplementation(startTourMock);
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  tourRunner.resetTourForTests();
  localStorage.clear();
});

describe('TourAutoStart', () => {
  it('starts the tour once on first visit to the dashboard', async () => {
    renderWithProviders(<TourAutoStart />, {
      permissions: [{ code: 'reporte.ver', scope: 'OWN' }],
      initialEntries: ['/dashboard'],
    });

    await waitFor(() => expect(startTourMock).toHaveBeenCalledTimes(1));
    const steps = startTourMock.mock.calls[0]?.[0] ?? [];
    expect(steps.map((step) => step.id)).toEqual(['welcome', 'dashboard', 'help-menu']);
  });

  it('starts the tour on the home page too', async () => {
    renderWithProviders(<TourAutoStart />, { permissions: GRANTS, initialEntries: ['/'] });

    await waitFor(() => expect(startTourMock).toHaveBeenCalledTimes(1));
  });

  it('does not start it when already seen', async () => {
    markTourSeen(DEFAULT_USER_ID, 'READER');

    renderWithProviders(<TourAutoStart />, { permissions: GRANTS, initialEntries: ['/dashboard'] });

    // El efecto ya corrió cuando el router terminó de montar la ruta raíz.
    await waitFor(() => expect(localStorage.length).toBeGreaterThan(0));
    expect(startTourMock).not.toHaveBeenCalled();
  });

  it('does not auto-start a stale version of the tour', async () => {
    // Clave de HU-073: cuenta como versión 1, menor a la vigente.
    localStorage.setItem(`sigoa.onboarding.tour-seen.${DEFAULT_USER_ID}`, '1');

    renderWithProviders(<TourAutoStart />, { permissions: GRANTS, initialEntries: ['/dashboard'] });

    await waitFor(() => expect(document.body).toBeInTheDocument());
    expect(startTourMock).not.toHaveBeenCalled();
  });

  it('starts one tour under StrictMode and a remount', async () => {
    const view = renderWithProviders(
      <StrictMode>
        <TourAutoStart />
      </StrictMode>,
      { permissions: GRANTS, initialEntries: ['/dashboard'] },
    );
    await waitFor(() => expect(startTourMock).toHaveBeenCalledTimes(1));

    view.unmount();
    renderWithProviders(
      <StrictMode>
        <TourAutoStart />
      </StrictMode>,
      { permissions: GRANTS, initialEntries: ['/'] },
    );
    await waitFor(() => expect(document.body).toBeInTheDocument());
    expect(startTourMock).toHaveBeenCalledTimes(1);
  });

  it('does not start it on other routes', async () => {
    renderWithProviders(<TourAutoStart />, { permissions: GRANTS, initialEntries: ['/usuarios'] });

    await waitFor(() => expect(document.body).toBeInTheDocument());
    expect(startTourMock).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('does not start it when the skip key is set', async () => {
    localStorage.setItem('sigoa.onboarding.skip', '1');

    renderWithProviders(<TourAutoStart />, { permissions: GRANTS, initialEntries: ['/dashboard'] });

    await waitFor(() => expect(document.body).toBeInTheDocument());
    expect(startTourMock).not.toHaveBeenCalled();
  });

  it('starts exactly one tour under StrictMode', async () => {
    renderWithProviders(
      <StrictMode>
        <TourAutoStart />
      </StrictMode>,
      { permissions: GRANTS, initialEntries: ['/dashboard'] },
    );

    await waitFor(() => expect(startTourMock).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(`sigoa.onboarding.tour-seen.${DEFAULT_USER_ID}.READER`)).toBe(
      String(TOUR_CONTENT_VERSION),
    );
  });

  it('waits for menu permissions before starting', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('http://localhost:3000/me/permissions', async () => {
        await gate;
        return HttpResponse.json({ permissions: GRANTS });
      }),
    );

    renderWithProviders(<TourAutoStart />, { permissions: null, initialEntries: ['/dashboard'] });

    await waitFor(() => expect(document.body).toBeInTheDocument());
    expect(startTourMock).not.toHaveBeenCalled();

    release();

    await waitFor(() => expect(startTourMock).toHaveBeenCalledTimes(1));
  });
});
