import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Driver } from 'driver.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { resetTourForTests, setDriverFactoryForTests } from '../lib/tour-runner';
import { FlowTourButton } from './flow-tour-button';
import { HelpMenu } from './help-menu';

const drive = vi.fn();
const destroy = vi.fn();
const GRANTS = [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }] as const;

beforeEach(() => {
  drive.mockClear();
  destroy.mockClear();
  setDriverFactoryForTests(() => ({ drive, destroy }) as unknown as Driver);
});

afterEach(() => {
  resetTourForTests();
  setDriverFactoryForTests(null);
});

describe('FlowTourButton (HU-095, CA7)', () => {
  it('starts the flow of the screen once even with a double click', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FlowTourButton screen="/mis-cursos" />, { permissions: GRANTS });

    const button = await screen.findByRole('button', { name: 'Cómo funciona' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.dblClick(button);

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
  });

  it('renders nothing on a screen without flows', () => {
    renderWithProviders(<FlowTourButton screen="/usuarios" />, { permissions: GRANTS });

    expect(screen.queryByRole('button', { name: /Cómo funciona/ })).not.toBeInTheDocument();
  });

  it('offers a menu with both flows on the results screen', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FlowTourButton screen="/resultados" />, { permissions: GRANTS });

    const trigger = await screen.findByRole('button', { name: /Cómo funciona/ });
    await waitFor(() => expect(trigger).toBeEnabled());
    await user.click(trigger);

    expect(await screen.findAllByRole('menuitem')).toHaveLength(2);
    await user.click(screen.getAllByRole('menuitem')[0]!);
    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
  });

  it('adds «Cómo funciona» items to the help menu only on a screen with flows', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS, initialEntries: ['/mis-cursos'] });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));

    expect(await screen.findByRole('menuitem', { name: /^Cómo funciona: / })).toBeInTheDocument();
  });

  it('does not add flow items to the help menu on the dashboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    await screen.findByRole('menuitem', { name: 'Glosario' });

    expect(screen.queryByRole('menuitem', { name: /^Cómo funciona: / })).not.toBeInTheDocument();
  });
});
