import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { PendingInstrumentsPage } from './pending-instruments-page';

const APPROVE_PERMISSIONS = [{ code: 'instrumento.aprobar', scope: 'GLOBAL' as const }];

describe('PendingInstrumentsPage (HU-057, T-057-19)', () => {
  it('renders pending instruments with course, semester, and review link', async () => {
    server.use(
      http.get('*/instruments/pending-approval', () =>
        HttpResponse.json({
          items: [
            {
              id: 'inst-1',
              courseOfferingId: 'co-1',
              courseName: 'Tesis II',
              semesterCode: '2026-2',
              type: 'RUBRIC',
              title: 'Rúbrica de informe final',
              version: 1,
              status: 'PENDING_APPROVAL',
              maxScore: 20,
              criteriaCount: 5,
              updatedAt: '2026-12-08T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<PendingInstrumentsPage />, { permissions: APPROVE_PERMISSIONS });

    expect(await screen.findByText('Tesis II')).toBeInTheDocument();
    expect(screen.getByText('2026-2')).toBeInTheDocument();
    expect(screen.getByText('Rúbrica de informe final')).toBeInTheDocument();
    expect(screen.getByText('En aprobación')).toBeInTheDocument();
    const reviewLink = screen.getByRole('link', { name: 'Revisar' });
    expect(reviewLink).toHaveAttribute('href', '/instrumentos/inst-1');
  });

  it('renders the pending list anchor with data', async () => {
    server.use(
      http.get('*/instruments/pending-approval', () =>
        HttpResponse.json({
          items: [
            {
              id: 'inst-1',
              courseOfferingId: 'co-1',
              courseName: 'Tesis II',
              semesterCode: '2026-2',
              type: 'RUBRIC',
              title: 'Rúbrica de informe final',
              version: 1,
              status: 'PENDING_APPROVAL',
              maxScore: 20,
              criteriaCount: 5,
              updatedAt: '2026-12-08T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const { container } = renderWithProviders(<PendingInstrumentsPage />, {
      permissions: APPROVE_PERMISSIONS,
    });

    const table = await screen.findByRole('table');
    const anchors = container.querySelectorAll('[data-tour="page:instruments-pending-list"]');
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toContainElement(table);
  });

  it('shows the empty state when there are no pending instruments', async () => {
    server.use(
      http.get('*/instruments/pending-approval', () =>
        HttpResponse.json({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<PendingInstrumentsPage />, { permissions: APPROVE_PERMISSIONS });

    expect(
      await screen.findByText('No hay instrumentos pendientes de aprobación'),
    ).toBeInTheDocument();
  });

  it('renders the same anchor around the empty state', async () => {
    server.use(
      http.get('*/instruments/pending-approval', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
    );

    const { container } = renderWithProviders(<PendingInstrumentsPage />, {
      permissions: APPROVE_PERMISSIONS,
    });

    const empty = await screen.findByText('No hay instrumentos pendientes de aprobación');
    const anchors = container.querySelectorAll('[data-tour="page:instruments-pending-list"]');
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toContainElement(empty);
  });

  it('shows error state with retry and handles pagination', async () => {
    let attempts = 0;
    server.use(
      http.get('*/instruments/pending-approval', ({ request }) => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ message: 'Fallo temporal' }, { status: 500 });
        }
        const url = new URL(request.url);
        const page = Number(url.searchParams.get('page') ?? '1');
        return HttpResponse.json({
          items: [
            {
              id: `inst-p${page}`,
              courseOfferingId: 'co-1',
              courseName: `Curso página ${page}`,
              semesterCode: '2026-2',
              type: 'CHECKLIST',
              title: `Lista ${page}`,
              version: 1,
              status: 'PENDING_APPROVAL',
              maxScore: 10,
              criteriaCount: 5,
              updatedAt: '2026-12-08T10:00:00.000Z',
            },
          ],
          total: 25,
          page,
          pageSize: 20,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<PendingInstrumentsPage />, { permissions: APPROVE_PERMISSIONS });

    const retryButton = await screen.findByRole('button', { name: /Reintentar/i });
    await user.click(retryButton);

    expect(await screen.findByText('Curso página 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Curso página 2')).toBeInTheDocument();
  });

  it('shows access denied without retry on 403', async () => {
    server.use(
      http.get('*/instruments/pending-approval', () =>
        HttpResponse.json({ message: 'Sin permiso' }, { status: 403 }),
      ),
    );

    renderWithProviders(<PendingInstrumentsPage />, { permissions: [] });

    expect(await screen.findByText('Acceso denegado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reintentar/i })).not.toBeInTheDocument();
  });

  it('shows Sin puntaje instead of 0', async () => {
    server.use(
      http.get('*/instruments/pending-approval', () =>
        HttpResponse.json({
          items: [
            {
              id: 'inst-obs',
              courseOfferingId: 'co-1',
              courseName: 'Tesis II',
              semesterCode: '2026-2',
              type: 'OBSERVATION_GUIDE',
              title: 'Guía de sustentación',
              version: 1,
              status: 'PENDING_APPROVAL',
              maxScore: 0,
              criteriaCount: 6,
              updatedAt: '2026-12-08T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<PendingInstrumentsPage />, { permissions: APPROVE_PERMISSIONS });

    expect(await screen.findByText('Sin puntaje (guía cualitativa)')).toBeInTheDocument();
  });
});
