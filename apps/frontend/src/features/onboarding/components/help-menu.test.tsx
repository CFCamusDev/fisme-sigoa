import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Driver } from 'driver.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { resetTourForTests, setDriverFactoryForTests } from '../lib/tour-runner';
import { markTourSeen } from '../lib/tour-storage';
import { HelpMenu } from './help-menu';

const drive = vi.fn();
const destroy = vi.fn();

const GRANTS = [{ code: 'ejecucion.ver', scope: 'GLOBAL' }] as const;

beforeEach(() => {
  drive.mockClear();
  destroy.mockClear();
  localStorage.clear();
  setDriverFactoryForTests(() => ({ drive, destroy }) as unknown as Driver);
});

afterEach(() => {
  resetTourForTests();
  setDriverFactoryForTests(null);
  localStorage.clear();
});

async function enabledItem(name: string) {
  const item = await screen.findByRole('menuitem', { name });
  await waitFor(() => expect(item).not.toHaveAttribute('data-disabled'));
  return item;
}

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
  const item = await screen.findByRole('menuitem', { name: 'Ver tour' });
  // El tour espera a los permisos y al avance: el ítem se habilita cuando ambos se resolvieron.
  await waitFor(() => expect(item).not.toHaveAttribute('data-disabled'));
  return item;
}

describe('HelpMenu', () => {
  it('restarts the tour from the help menu even if already seen', async () => {
    const user = userEvent.setup();
    markTourSeen('usr-test-default', 'READER');
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    await user.click(await openMenu(user));

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
  });

  it('ignores a second selection while the tour is running', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    await user.click(await openMenu(user));
    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
    await user.click(await openMenu(user));

    await waitFor(() => expect(screen.queryByRole('menuitem')).not.toBeInTheDocument());
    expect(drive).toHaveBeenCalledTimes(1);
  });

  it('is operable with the keyboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    const trigger = await screen.findByRole('button', { name: 'Menú de ayuda' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const item = await enabledItem('Ver tour');
    expect(item).toBeVisible();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
  });

  it('flags a newer tour version in the help menu without starting it', async () => {
    const user = userEvent.setup();
    localStorage.setItem('sigoa.onboarding.tour-seen.usr-test-default', '1');
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    const trigger = await screen.findByRole('button', { name: /hay un recorrido nuevo/i });
    expect(screen.getByTestId('help-new-dot')).toBeInTheDocument();
    await user.click(trigger);
    expect(await screen.findByRole('menuitem', { name: 'Ver tour · nuevo' })).toBeVisible();
    expect(drive).not.toHaveBeenCalled();
  });

  it('does not flag the menu when the current version was seen', async () => {
    markTourSeen('usr-test-default', 'READER');
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    expect(await screen.findByRole('button', { name: 'Menú de ayuda' })).toBeInTheDocument();
    expect(screen.queryByTestId('help-new-dot')).not.toBeInTheDocument();
  });

  it('offers the teacher tour for a second profile', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, {
      permissions: [
        { code: 'sesion.editar', scope: 'GLOBAL' },
        { code: 'instrumento.editar', scope: 'OWN' },
      ],
    });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    await user.click(await enabledItem('Ver tour de Docente'));

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
    expect(
      localStorage.getItem('sigoa.onboarding.tour-seen.usr-test-default.TEACHER'),
    ).not.toBeNull();
  });

  it('does not offer the teacher tour to a single-profile user', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    await screen.findByRole('menuitem', { name: 'Ver tour' });
    expect(screen.queryByRole('menuitem', { name: 'Ver tour de Docente' })).not.toBeInTheDocument();
  });

  it('starts one tour on a double click', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    await user.dblClick(await enabledItem('Ver tour'));

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('menuitem')).not.toBeInTheDocument());
    expect(drive).toHaveBeenCalledTimes(1);
  });
});
