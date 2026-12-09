import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { PendingReviewMeasurementsPage } from './pending-review-measurements-page';

const REVIEW_PERMISSIONS = [{ code: 'medicion.revisar', scope: 'GLOBAL' as const }];

function pendingItem(suffix: string, courseName: string) {
  return {
    id: `meas-${suffix}`,
    courseOfferingId: `co-${suffix}`,
    instrumentId: `inst-${suffix}`,
    courseName,
    semesterCode: '2026-2',
    instrumentTitle: `Rúbrica ${suffix}`,
    instrumentVersion: 2,
    status: 'SENT' as const,
    submittedAt: '2026-12-08T10:00:00.000Z',
  };
}

describe('PendingReviewMeasurementsPage (HU-059, T-059-19)', () => {
  it('renders sent measurements with a link to review each one', async () => {
    server.use(
      http.get('*/measurements/pending-review', () =>
        HttpResponse.json({
          items: [pendingItem('1', 'Tesis II')],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<PendingReviewMeasurementsPage />, { permissions: REVIEW_PERMISSIONS });

    expect(await screen.findByText('Tesis II')).toBeInTheDocument();
    expect(screen.getByText('2026-2')).toBeInTheDocument();
    expect(screen.getByText('Rúbrica 1')).toBeInTheDocument();
    expect(screen.getByText('Enviada')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Revisar' })).toHaveAttribute(
      'href',
      '/cursos-semestre/co-1/medicion/inst-1',
    );
  });

  it('shows the empty state when nothing is waiting for review', async () => {
    server.use(
      http.get('*/measurements/pending-review', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
    );

    renderWithProviders(<PendingReviewMeasurementsPage />, { permissions: REVIEW_PERMISSIONS });

    expect(await screen.findByText('No hay mediciones pendientes de revisión')).toBeInTheDocument();
  });

  it('retries after an error and paginates', async () => {
    let attempts = 0;
    server.use(
      http.get('*/measurements/pending-review', ({ request }) => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ message: 'Fallo temporal' }, { status: 500 });
        }
        const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
        return HttpResponse.json({
          items: [pendingItem(String(page), `Curso página ${page}`)],
          total: 25,
          page,
          pageSize: 20,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<PendingReviewMeasurementsPage />, { permissions: REVIEW_PERMISSIONS });

    await user.click(await screen.findByRole('button', { name: /Reintentar/i }));
    expect(await screen.findByText('Curso página 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Curso página 2')).toBeInTheDocument();
  });

  it('shows access denied without retry on 403', async () => {
    server.use(
      http.get('*/measurements/pending-review', () =>
        HttpResponse.json({ message: 'Sin permiso' }, { status: 403 }),
      ),
    );

    renderWithProviders(<PendingReviewMeasurementsPage />, { permissions: [] });

    expect(await screen.findByText('Acceso denegado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reintentar/i })).not.toBeInTheDocument();
  });
});
