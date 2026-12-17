import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { WhatNowDialog } from './what-now-dialog';

const URL = 'http://localhost:3000/me/onboarding-progress';

const PRESIDENT_GRANTS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'medicion.revisar', scope: 'GLOBAL' },
  { code: 'comite.ver', scope: 'GLOBAL' },
] as const;

function respondWith(milestones: unknown[]) {
  server.use(http.get(URL, () => HttpResponse.json({ milestones })));
}

describe('WhatNowDialog (HU-095, CA6)', () => {
  it('shows the next pending step with a link and focuses it', async () => {
    respondWith([
      { key: 'COMMITTEE_CURRENT', done: false },
      { key: 'INSTRUMENTS_PENDING', done: false, count: 3 },
    ]);
    renderWithProviders(<WhatNowDialog open onOpenChange={vi.fn()} />, {
      permissions: PRESIDENT_GRANTS,
    });

    const dialog = await screen.findByRole('dialog', { name: '¿Qué debo hacer ahora?' });
    const link = await within(dialog).findByRole('link', { name: 'Ir a Comité de Calidad' });
    await waitFor(() => expect(link).toHaveFocus());
    expect(within(dialog).getByText('Tu siguiente paso')).toBeInTheDocument();
    expect(within(dialog).getByText('Instrumentos por aprobar · 3')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Ir a Instrumentos por aprobar' }),
    ).toBeVisible();
  });

  it('says the user is up to date when nothing is pending', async () => {
    respondWith([
      { key: 'COMMITTEE_CURRENT', done: true },
      { key: 'INSTRUMENTS_PENDING', done: true, count: 0 },
    ]);
    renderWithProviders(<WhatNowDialog open onOpenChange={vi.fn()} />, {
      permissions: PRESIDENT_GRANTS,
    });

    expect(await screen.findByText('Estás al día.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows a loading message while the progress is held', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(URL, async () => {
        await gate;
        return HttpResponse.json({ milestones: [{ key: 'COMMITTEE_CURRENT', done: false }] });
      }),
    );
    renderWithProviders(<WhatNowDialog open onOpenChange={vi.fn()} />, {
      permissions: PRESIDENT_GRANTS,
    });

    expect(await screen.findByText('Cargando tu avance…')).toBeInTheDocument();
    release();

    expect(await screen.findByRole('link', { name: 'Ir a Comité de Calidad' })).toBeVisible();
  });

  it('shows an error with a retry', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(URL, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'INTERNAL_ERROR', message: 'Error interno' } },
              { status: 500 },
            )
          : HttpResponse.json({ milestones: [{ key: 'COMMITTEE_CURRENT', done: false }] });
      }),
    );
    renderWithProviders(<WhatNowDialog open onOpenChange={vi.fn()} />, {
      permissions: PRESIDENT_GRANTS,
    });

    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: 'Ir a Comité de Calidad' })).toBeVisible();
  });

  it('closes when the user follows the link', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    respondWith([{ key: 'COMMITTEE_CURRENT', done: false }]);
    renderWithProviders(<WhatNowDialog open onOpenChange={onOpenChange} />, {
      permissions: PRESIDENT_GRANTS,
    });

    await user.click(await screen.findByRole('link', { name: 'Ir a Comité de Calidad' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
