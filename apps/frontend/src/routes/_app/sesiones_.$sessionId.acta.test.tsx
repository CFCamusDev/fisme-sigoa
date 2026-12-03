import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MinutesPage } from '@/features/minutes';
import { renderWithProviders } from '@/test/render';
import { Route } from './sesiones_.$sessionId.acta';

describe('SessionMinutesRoute (/sesiones/$sessionId/acta) (HU-042, T-042-02)', () => {
  it('redirects to the dashboard without the acta.ver permission', async () => {
    const beforeLoad = Route.options.beforeLoad as (() => Promise<unknown>) | undefined;
    expect(typeof beforeLoad).toBe('function');
    await expect(beforeLoad?.()).rejects.toBeDefined();
  }, 2_000);

  it('renders the minutes heading for the session', async () => {
    renderWithProviders(<MinutesPage sessionId="sess-1" />);

    expect(await screen.findByRole('heading', { name: 'Acta de la sesión' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Volver a sesiones/ })).toBeInTheDocument();
  }, 2_000);
});
