import { StrictMode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Driver } from 'driver.js';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { resetTourForTests, setDriverFactoryForTests } from '../lib/tour-runner';
import { FirstStepsPanel } from './first-steps-panel';
import { HelpMenu } from './help-menu';

const URL = 'http://localhost:3000/me/onboarding-progress';
const drive = vi.fn();
const destroy = vi.fn();

const PRESIDENT_GRANTS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'comite.ver', scope: 'GLOBAL' },
] as const;

beforeEach(() => {
  drive.mockClear();
  destroy.mockClear();
  setDriverFactoryForTests(() => ({ drive, destroy }) as unknown as Driver);
});

afterEach(() => {
  resetTourForTests();
  setDriverFactoryForTests(null);
});

describe('Primeros pasos y Ayuda (HU-095, CA4-CA6)', () => {
  it('opens «¿Qué debo hacer ahora?» from the help menu right below «Ver tour»', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(URL, () =>
        HttpResponse.json({ milestones: [{ key: 'COMMITTEE_CURRENT', done: false }] }),
      ),
    );
    renderWithProviders(<HelpMenu />, { permissions: PRESIDENT_GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
    expect(items.indexOf('¿Qué debo hacer ahora?')).toBe(items.indexOf('Ver tour') + 1);

    await user.click(screen.getByRole('menuitem', { name: '¿Qué debo hacer ahora?' }));

    expect(await screen.findByRole('link', { name: 'Ir a Comité de Calidad' })).toBeVisible();
  });

  it('starts a single tour on a double click', async () => {
    const user = userEvent.setup();
    server.use(http.get(URL, () => HttpResponse.json({ milestones: [] })));
    renderWithProviders(<HelpMenu />, { permissions: PRESIDENT_GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    const item = await screen.findByRole('menuitem', { name: 'Ver tour' });
    await waitFor(() => expect(item).not.toHaveAttribute('data-disabled'));
    await user.dblClick(item);

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
  });

  it('shares one request among panel, tour and dialog across five rounds', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(URL, () => {
        calls += 1;
        return HttpResponse.json({ milestones: [{ key: 'COMMITTEE_CURRENT', done: false }] });
      }),
    );
    renderWithProviders(
      <StrictMode>
        <HelpMenu />
        <FirstStepsPanel />
      </StrictMode>,
      { permissions: PRESIDENT_GRANTS },
    );
    await screen.findByText('0 de 1 listos');

    for (let round = 0; round < 5; round += 1) {
      await user.click(screen.getByRole('button', { name: 'Menú de ayuda' }));
      await user.click(await screen.findByRole('menuitem', { name: '¿Qué debo hacer ahora?' }));
      await user.click(await screen.findByRole('link', { name: 'Ir a Comité de Calidad' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }

    expect(calls).toBe(1);
  });
});
