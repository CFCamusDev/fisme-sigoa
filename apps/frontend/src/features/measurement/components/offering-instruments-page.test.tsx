import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { useTourPreviewStore } from '@/features/onboarding';
import { useAuthStore } from '@/stores/auth.store';
import { server } from '@/test/msw/server';
import { createTestQueryClient, renderWithProviders } from '@/test/render';
import { OfferingInstrumentsPage } from './offering-instruments-page';
import { INSTRUMENT_ROW_ACTIONS } from '../lib/instrument-row-actions';

const EDIT_PERMISSIONS = [
  { code: 'instrumento.ver', scope: 'OWN' as const },
  { code: 'instrumento.editar', scope: 'OWN' as const },
];

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('OfferingInstrumentsPage (HU-055, T-055-31)', () => {
  it('lists the instruments of the course with the course name', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [
            {
              id: 'inst-1',
              type: 'RUBRIC',
              title: 'Rúbrica final',
              version: 1,
              status: 'DRAFT',
              maxScore: 20,
              exampleCode: null,
              criteriaCount: 5,
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('Instrumentos de Tesis II')).toBeInTheDocument();
    expect(screen.getByText('Rúbrica final')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
  });

  it('marks only the first measurement link for the tour (HU-095, T-095-30)', async () => {
    const instrument = (id: string, status: string) => ({
      id,
      type: 'RUBRIC',
      title: `Rúbrica ${id}`,
      version: 1,
      status,
      maxScore: 20,
      exampleCode: null,
      criteriaCount: 5,
      updatedAt: '2026-12-07T00:00:00.000Z',
    });
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [
            instrument('draft', 'DRAFT'),
            instrument('a', 'APPROVED'),
            instrument('b', 'APPROVED'),
          ],
          total: 3,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: [...EDIT_PERMISSIONS, { code: 'medicion.ver', scope: 'OWN' as const }],
    });

    const links = await screen.findAllByRole('link', { name: 'Registrar medición' });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('data-tour', 'page:instrument-measure-link');
    expect(links[1]).not.toHaveAttribute('data-tour');
  });

  it('shows the empty state', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('Este curso aún no tiene instrumentos')).toBeInTheDocument();
  });

  it('renders the example slot only during the tour, preview labels equal the real table headers and buttons', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });
    await screen.findByText('Este curso aún no tiene instrumentos');

    expect(document.querySelector('[data-tour-preview]')).toBeNull();
    act(() => useTourPreviewStore.getState().show('row-actions-instruments'));
    expect(
      document.querySelector(
        '[data-tour="page:preview-row-actions-instruments"] [data-tour-preview]',
      ),
    ).not.toBeNull();
    // Los encabezados y botones de la vista salen de las mismas constantes que la tabla real.
    expect(
      Array.from(document.querySelectorAll('[data-tour-preview] [data-tour-item]')).map(
        (node) => node.textContent,
      ),
    ).toEqual(INSTRUMENT_ROW_ACTIONS.map((item) => item.label));
    expect(screen.queryByText('Este curso aún no tiene instrumentos')).not.toBeInTheDocument();
    act(() => useTourPreviewStore.getState().hide());
    expect(document.querySelector('[data-tour-preview]')).toBeNull();
    expect(screen.queryByText('Este curso aún no tiene instrumentos')).toBeInTheDocument();
  });

  it('creates an instrument and opens the builder', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments', () =>
        HttpResponse.json(
          {
            instrument: {
              id: 'new-inst-1',
              courseOfferingId: 'co-1',
              exampleCode: null,
              type: 'RUBRIC',
              title: 'Rúbrica creada',
              version: 1,
              status: 'DRAFT',
              maxScore: 0,
              sourceInstrumentId: null,
              observation: null,
              criteria: [],
              createdAt: '2026-12-07T00:00:00.000Z',
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          },
          { status: 201 },
        ),
      ),
    );

    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const userId = 'usr-offering-test';
    useAuthStore.setState({
      accessToken: 'test-access-token',
      accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
      refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      user: {
        id: userId,
        names: 'Docente',
        firstSurname: 'Prueba',
        secondSurname: null,
        email: 'docente.prueba@untrm.edu.pe',
      },
    });
    queryClient.setQueryData(['me', 'permissions', userId], {
      permissions: EDIT_PERMISSIONS,
    });

    const rootRoute = createRootRoute({ component: () => <Outlet /> });
    const listRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/cursos-semestre/$offeringId/instrumentos',
      component: () => <OfferingInstrumentsPage offeringId="co-1" />,
    });
    const builderRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/instrumentos/$instrumentId',
      component: () => <div>Constructor</div>,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([listRoute, builderRoute]),
      history: createMemoryHistory({
        initialEntries: ['/cursos-semestre/co-1/instrumentos'],
      }),
    });
    await router.load();

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /Crear instrumento/i }));
    await user.type(screen.getByLabelText('Título'), 'Rúbrica creada');
    await user.click(screen.getByRole('button', { name: 'Crear instrumento' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/instrumentos/new-inst-1');
    });
  });

  it('shows the conflict message for a repeated title', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya existe un instrumento con ese título.',
              requestId: 'r1',
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: /Crear instrumento/i }));
    await user.type(screen.getByLabelText('Título'), 'Rúbrica repetida');
    await user.click(screen.getByRole('button', { name: 'Crear instrumento' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe un instrumento con ese título.',
    );
  });

  it('sends a single create request on a double click', async () => {
    const gate = createGate();
    let postCalls = 0;

    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments', async () => {
        postCalls += 1;
        await gate.ready;
        return HttpResponse.json(
          {
            instrument: {
              id: 'new-inst-2',
              courseOfferingId: 'co-1',
              exampleCode: null,
              type: 'RUBRIC',
              title: 'Rúbrica doble clic',
              version: 1,
              status: 'DRAFT',
              maxScore: 0,
              sourceInstrumentId: null,
              observation: null,
              criteria: [],
              createdAt: '2026-12-07T00:00:00.000Z',
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          },
          { status: 201 },
        );
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: /Crear instrumento/i }));
    await user.type(screen.getByLabelText('Título'), 'Rúbrica doble clic');

    const submitBtn = screen.getByRole('button', { name: 'Crear instrumento' });
    await user.dblClick(submitBtn);

    await waitFor(() => expect(submitBtn).toBeDisabled());
    expect(postCalls).toBe(1);

    gate.release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows Sin puntaje instead of 0', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [
            {
              id: 'inst-obs',
              exampleCode: null,
              type: 'OBSERVATION_GUIDE',
              title: 'Guía de sustentación',
              version: 1,
              status: 'DRAFT',
              maxScore: 0,
              criteriaCount: 3,
              updatedAt: '2026-12-08T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('Sin puntaje (guía cualitativa)')).toBeInTheDocument();
  });
});
