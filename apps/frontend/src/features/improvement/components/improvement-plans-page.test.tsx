import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ImprovementPlansPage } from './improvement-plans-page';

describe('ImprovementPlansPage (HU-065, T-065-19)', () => {
  it('renders empty state and hides Create button without plan_mejora.editar', async () => {
    server.use(
      http.get('*/improvement-plans', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
    );

    renderWithProviders(<ImprovementPlansPage />, {
      permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
    });

    expect(await screen.findByText('Aún no hay planes de mejora registrados.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Crear plan/i })).not.toBeInTheDocument();
  });

  it('renders error state when listing fails', async () => {
    server.use(
      http.get('*/improvement-plans', () =>
        HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Error' } }, { status: 500 }),
      ),
    );

    renderWithProviders(<ImprovementPlansPage />, {
      permissions: [
        { code: 'plan_mejora.ver', scope: 'GLOBAL' },
        { code: 'plan_mejora.editar', scope: 'GLOBAL' },
      ],
    });

    expect(
      await screen.findByText('No se pudieron cargar los planes de mejora.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Crear plan/i })).toBeInTheDocument();
  });

  it('lists plans with their status badges', async () => {
    server.use(
      http.get('*/improvement-plans', () =>
        HttpResponse.json({
          items: [
            {
              id: 'plan-1',
              programId: 'prog-1',
              year: 2027,
              status: 'APPROVED',
              resolutionId: 'res-1',
              submittedAt: '2027-04-02T10:00:00.000Z',
              approvedAt: '2027-04-10T10:00:00.000Z',
              actionCount: 3,
              createdAt: '2027-04-01T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<ImprovementPlansPage />, {
      permissions: [{ code: 'plan_mejora.ver', scope: 'GLOBAL' }],
    });

    expect(await screen.findByText('2027')).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /2027/i });
    expect(within(row).getByText('Aprobado')).toBeInTheDocument();
    expect(within(row).getByText('3')).toBeInTheDocument();
  });

  it.each([
    [[{ code: 'plan_mejora.ver', scope: 'GLOBAL' }], 'Consulta el plan de mejora del año'],
    [
      [
        { code: 'plan_mejora.ver', scope: 'GLOBAL' },
        { code: 'plan_mejora.editar', scope: 'GLOBAL' },
      ],
      'La resolución del Decano la registra el Presidente del Comité.',
    ],
    [
      [
        { code: 'plan_mejora.ver', scope: 'GLOBAL' },
        { code: 'plan_mejora.editar', scope: 'GLOBAL' },
        { code: 'resolucion.registrar', scope: 'GLOBAL' },
      ],
      'registra la resolución del Decano, envía el plan a aprobación',
    ],
  ] as const)('shows the subtitle for each permission set', async (permissions, expected) => {
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions })),
      http.get('*/improvement-plans', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
    );

    renderWithProviders(<ImprovementPlansPage />, { permissions });

    expect(await screen.findByText(new RegExp(expected))).toBeInTheDocument();
  });
});
