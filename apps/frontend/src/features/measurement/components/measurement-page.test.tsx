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
import { render, screen, waitFor, within } from '@testing-library/react';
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

describe('MeasurementPage review actions (HU-059, T-059-19)', () => {
  const sentDetail = {
    ...SAMPLE_DETAIL,
    measurement: {
      ...SAMPLE_DETAIL.measurement,
      status: 'SENT' as const,
      observations: null,
      submittedAt: '2026-12-08T10:00:00.000Z',
      reviewedAt: null,
    },
  };

  function transition(status: 'SENT' | 'REVIEWED' | 'IN_PROGRESS') {
    return {
      id: 'meas-1',
      courseOfferingId: 'co-1',
      instrumentId: 'inst-1',
      status,
      observations: null,
      submittedAt: '2026-12-08T10:00:00.000Z',
      reviewedAt: null,
      parametersUsed: null,
    };
  }

  it('submits once after confirming and blocks the button while pending', async () => {
    let postCount = 0;
    const gate = createGate();
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(SAMPLE_DETAIL),
      ),
      http.post('*/measurements/meas-1/submit', async () => {
        postCount += 1;
        await gate.ready;
        return HttpResponse.json(transition('SENT'));
      }),
    );

    const user = userEvent.setup();
    renderMeasurementPage([
      { code: 'medicion.ver', scope: 'OWN' },
      { code: 'medicion.enviar', scope: 'OWN' },
    ]);

    await user.click(await screen.findByRole('button', { name: 'Enviar a revisión' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Enviar a revisión' });
    await user.click(confirm);
    await waitFor(() => expect(postCount).toBe(1));
    expect(within(dialog).getByRole('button', { name: 'Enviando…' })).toBeDisabled();

    gate.release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(postCount).toBe(1);
  });

  it('lists the students still missing when the submit is rejected as incomplete', async () => {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(SAMPLE_DETAIL),
      ),
      http.post('*/measurements/meas-1/submit', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'No se puede enviar: faltan 1 estudiante(s).',
              details: [
                {
                  path: 'records.20260001',
                  message: 'Falta el puntaje o el motivo de «No evaluado» de Ana Prueba.',
                },
              ],
              requestId: 'req-1',
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderMeasurementPage([
      { code: 'medicion.ver', scope: 'OWN' },
      { code: 'medicion.enviar', scope: 'OWN' },
    ]);

    await user.click(await screen.findByRole('button', { name: 'Enviar a revisión' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar a revisión' }));

    expect(await screen.findByText(/de Ana Prueba/)).toBeInTheDocument();
  });

  it('shows return and review for a sent measurement and hides submit', async () => {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(sentDetail),
      ),
    );

    renderMeasurementPage([
      { code: 'medicion.ver', scope: 'GLOBAL' },
      { code: 'medicion.enviar', scope: 'OWN' },
      { code: 'medicion.revisar', scope: 'GLOBAL' },
      { code: 'medicion.devolver', scope: 'GLOBAL' },
    ]);

    expect(
      await screen.findByRole('button', { name: 'Devolver con observaciones' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar como revisada' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar a revisión' })).not.toBeInTheDocument();
    expect(screen.getByText('Medición enviada a revisión')).toBeInTheDocument();
  });

  it('hides the review actions without the review permissions', async () => {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(sentDetail),
      ),
    );

    renderMeasurementPage([{ code: 'medicion.ver', scope: 'OWN' }]);

    expect(await screen.findByText('Medición enviada a revisión')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Devolver/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Marcar como revisada/ })).not.toBeInTheDocument();
  });

  it('requires observations to return and sends them once', async () => {
    let body: unknown = null;
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(sentDetail),
      ),
      http.post('*/measurements/meas-1/return', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(transition('IN_PROGRESS'));
      }),
    );

    const user = userEvent.setup();
    renderMeasurementPage([
      { code: 'medicion.ver', scope: 'GLOBAL' },
      { code: 'medicion.devolver', scope: 'GLOBAL' },
    ]);

    await user.click(await screen.findByRole('button', { name: 'Devolver con observaciones' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));
    expect(body).toBeNull();

    await user.type(within(dialog).getByLabelText('Observaciones'), 'Revisa el criterio 2');
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));

    await waitFor(() => expect(body).toEqual({ observations: 'Revisa el criterio 2' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows the observations banner on a returned measurement', async () => {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json({
          ...SAMPLE_DETAIL,
          measurement: {
            ...SAMPLE_DETAIL.measurement,
            observations: 'Corrige los puntajes del criterio 2.',
            submittedAt: null,
            reviewedAt: null,
          },
        }),
      ),
    );

    renderMeasurementPage([{ code: 'medicion.ver', scope: 'OWN' }]);

    expect(await screen.findByText('Medición devuelta con observaciones')).toBeInTheDocument();
    expect(screen.getByText('Corrige los puntajes del criterio 2.')).toBeInTheDocument();
  });

  it('marks a sent measurement as reviewed after confirming', async () => {
    let postCount = 0;
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(sentDetail),
      ),
      http.post('*/measurements/meas-1/review', () => {
        postCount += 1;
        return HttpResponse.json(transition('REVIEWED'));
      }),
    );

    const user = userEvent.setup();
    renderMeasurementPage([
      { code: 'medicion.ver', scope: 'GLOBAL' },
      { code: 'medicion.revisar', scope: 'GLOBAL' },
    ]);

    await user.click(await screen.findByRole('button', { name: 'Marcar como revisada' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como revisada' }));

    await waitFor(() => expect(postCount).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('MeasurementPage blocked hint (HU-095, CA9)', () => {
  function notStartedWithInstrument(status: 'DRAFT' | 'APPROVED') {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'No iniciada', requestId: 'req-1' } },
          { status: 404 },
        ),
      ),
      http.get('*/instruments/inst-1', () =>
        HttpResponse.json({
          instrument: {
            id: 'inst-1',
            courseOfferingId: 'co-1',
            exampleCode: null,
            type: 'RUBRIC',
            title: 'Rúbrica de prueba',
            version: 1,
            status,
            maxScore: 20,
            sourceInstrumentId: null,
            observation: null,
            criteria: [],
            createdAt: '2027-03-01T10:00:00.000Z',
            updatedAt: '2027-03-01T10:00:00.000Z',
          },
        }),
      ),
    );
  }

  it('explains the instrument is not approved and links back to the instruments', async () => {
    notStartedWithInstrument('DRAFT');

    renderMeasurementPage([{ code: 'medicion.registrar', scope: 'OWN' }]);

    expect(await screen.findByRole('note')).toHaveTextContent('aún no está Aprobado');
    expect(screen.getAllByRole('link', { name: /Ver instrumentos/ })[0]).toHaveAttribute(
      'href',
      '/cursos-semestre/co-1/instrumentos',
    );
    expect(screen.queryByRole('button', { name: /Iniciar registro/i })).not.toBeInTheDocument();
  });

  it('keeps the start button when the instrument is approved', async () => {
    notStartedWithInstrument('APPROVED');

    renderMeasurementPage([{ code: 'medicion.registrar', scope: 'OWN' }]);

    expect(await screen.findByRole('button', { name: /Iniciar registro/i })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
