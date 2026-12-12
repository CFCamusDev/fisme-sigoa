import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { BlockedHint } from './blocked-hint';

const ACTION = {
  to: '/comite-calidad',
  label: 'Ir a Comité de Calidad',
  permission: 'comite.editar',
} as const;

function grant(...codes: string[]) {
  server.use(
    http.get('*/me/permissions', () =>
      HttpResponse.json({ permissions: codes.map((code) => ({ code, scope: 'GLOBAL' })) }),
    ),
  );
}

describe('BlockedHint (HU-095, CA9)', () => {
  it('shows the reason as a note with the link when the user has the permission', async () => {
    grant('comite.editar');
    renderWithProviders(
      <BlockedHint reason="No hay Comité vigente." action={ACTION} askTo="al Presidente" />,
      {
        permissions: [{ code: 'comite.editar', scope: 'GLOBAL' }],
      },
    );

    expect(await screen.findByRole('note')).toHaveTextContent('No hay Comité vigente.');
    const link = await screen.findByRole('link', { name: /Ir a Comité de Calidad/ });
    expect(link).toHaveAttribute('href', '/comite-calidad');
  });

  it('asks someone else when the user lacks the permission', async () => {
    grant('comite.ver');
    renderWithProviders(
      <BlockedHint
        reason="No hay Comité vigente."
        action={ACTION}
        askTo="al Presidente del Comité"
      />,
      { permissions: [{ code: 'comite.ver', scope: 'GLOBAL' }] },
    );

    expect(await screen.findByText('Pídelo al Presidente del Comité.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('links without a permission requirement', async () => {
    grant();
    renderWithProviders(
      <BlockedHint
        reason="El instrumento no está Aprobado."
        action={{ to: '/mis-cursos', label: 'Ver instrumentos' }}
      />,
      { permissions: [] },
    );

    expect(await screen.findByRole('link', { name: /Ver instrumentos/ })).toBeVisible();
  });

  it('shows only the reason without an action', async () => {
    renderWithProviders(<BlockedHint reason="Aún no disponible." />, { permissions: [] });

    expect(await screen.findByRole('note')).toHaveTextContent('Aún no disponible.');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
