import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { useAuthStore } from '@/stores/auth.store';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { MeasurementPage } from './measurement-page';

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

function renderMeasurementPage(
  permissions: readonly { code: string; scope: 'OWN' | 'GLOBAL' }[],
  strictMode = false,
) {
  useAuthStore.setState({
    accessToken: 'test-access-token',
    accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
    refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    user: {
      id: 'teacher-1',
      names: 'Docente',
      firstSurname: 'Prueba',
      secondSurname: null,
      email: 'docente@example.test',
    },
  });

  const rootRoute = createRootRoute({ component: Outlet });
  const measurementRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/cursos-semestre/$offeringId/medicion/$instrumentId',
    component: () => <MeasurementPage offeringId="co-1" instrumentId="inst-1" />,
  });
  const instrumentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/cursos-semestre/$offeringId/instrumentos',
    component: () => <div>Instrumentos</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([measurementRoute, instrumentsRoute]),
    history: createMemoryHistory({
      initialEntries: ['/cursos-semestre/co-1/medicion/inst-1'],
    }),
  });
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['me', 'permissions', 'teacher-1'], {
    userId: 'teacher-1',
    roles: ['TEACHER'],
    permissions: [...permissions],
  });
  server.use(
    http.get('*/me/permissions', () =>
      HttpResponse.json({
        userId: 'teacher-1',
        roles: ['TEACHER'],
        permissions: [...permissions],
      }),
    ),
  );

  const tree = (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );

  return render(strictMode ? <StrictMode>{tree}</StrictMode> : tree);
}

const SAMPLE_DETAIL = {
  courseOffering: { id: 'co-1', courseName: 'Ingeniería de Software', semesterCode: '2026-2' },
  instrument: {
    id: 'inst-1',
    type: 'RUBRIC' as const,
    title: 'Rúbrica Proyecto',
    version: 1,
    status: 'APPROVED' as const,
    maxScore: 20,
    criteria: [],
    indicators: [],
  },
  measurement: {
    id: 'meas-1',
    courseOfferingId: 'co-1',
    instrumentId: 'inst-1',
    status: 'IN_PROGRESS' as const,
    createdAt: '2026-12-08T10:00:00.000Z',
  },
  threshold: 14,
  records: [],
};

describe('MeasurementPage (HU-058, T-058-30)', () => {
  it('shows empty state on 404 with start button only when actor has medicion.registrar', async () => {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'No iniciada', requestId: 'req-1' } },
          { status: 404 },
        ),
      ),
    );

    renderMeasurementPage([{ code: 'medicion.ver', scope: 'OWN' }]);

    expect(
      await screen.findByText('El registro de este instrumento aún no se inició'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Iniciar registro/i })).not.toBeInTheDocument();
  });

  it('sends a single start request on repeated clicks', async () => {
    let started = false;
    let postCount = 0;
    const gate = createGate();

    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () => {
        if (!started) {
          return HttpResponse.json(
            { error: { code: 'NOT_FOUND', message: 'No iniciada', requestId: 'req-1' } },
            { status: 404 },
          );
        }
        return HttpResponse.json(SAMPLE_DETAIL);
      }),
      http.post('*/course-offerings/co-1/measurements', async () => {
        postCount += 1;
        await gate.ready;
        started = true;
        return HttpResponse.json(
          {
            measurement: SAMPLE_DETAIL.measurement,
            created: true,
            studentsLoaded: 2,
            studentsTotal: 2,
          },
          { status: 201 },
        );
      }),
    );

    const user = userEvent.setup();
    renderMeasurementPage([
      { code: 'medicion.ver', scope: 'OWN' },
      { code: 'medicion.registrar', scope: 'OWN' },
    ]);

    const startButton = await screen.findByRole('button', { name: /Iniciar registro/i });
    await user.click(startButton);
    await waitFor(() => expect(postCount).toBe(1));
    expect(startButton).toBeDisabled();

    gate.release();
    expect(await screen.findByText(/Medición: Rúbrica Proyecto/i)).toBeInTheDocument();
    expect(postCount).toBe(1);
  });

  it('loads once under StrictMode', async () => {
    let getCount = 0;
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () => {
        getCount += 1;
        return HttpResponse.json(SAMPLE_DETAIL);
      }),
    );

    renderMeasurementPage([{ code: 'medicion.ver', scope: 'OWN' }], true);

    expect(await screen.findByText(/Medición: Rúbrica Proyecto/i)).toBeInTheDocument();
    expect(getCount).toBe(1);
  });
});
