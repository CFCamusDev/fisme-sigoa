import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { markTourSeen } from '../lib/tour-storage';
import { HelpMenu } from './help-menu';

const { drive, destroy } = vi.hoisted(() => ({ drive: vi.fn(), destroy: vi.fn() }));

vi.mock('driver.js', () => ({ driver: () => ({ drive, destroy }) }));
vi.mock('driver.js/dist/driver.css', () => ({}));

import { resetTourForTests } from '../lib/tour-runner';

const GRANTS = [{ code: 'ejecucion.ver', scope: 'GLOBAL' }] as const;

beforeEach(() => {
  drive.mockClear();
  destroy.mockClear();
  localStorage.clear();
});

afterEach(() => {
  resetTourForTests();
  localStorage.clear();
});

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
  return screen.findByRole('menuitem', { name: 'Ver tour' });
}

describe('HelpMenu', () => {
  it('restarts the tour from the help menu even if already seen', async () => {
    const user = userEvent.setup();
    markTourSeen('usr-test-default');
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
    const item = await screen.findByRole('menuitem', { name: 'Ver tour' });
    expect(item).toBeVisible();
    await user.keyboard('{ArrowDown}{Enter}');

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
  });
});
