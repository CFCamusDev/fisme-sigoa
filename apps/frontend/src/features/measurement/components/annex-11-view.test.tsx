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
import { describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth.store';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { Annex11View } from './annex-11-view';
import { MeasurementPage } from './measurement-page';

const VIEW_PERMISSIONS = [{ code: 'medicion.ver', scope: 'OWN' as const }];
const DOWNLOAD_PERMISSIONS = [
  ...VIEW_PERMISSIONS,
  { code: 'documento.descargar', scope: 'OWN' as const },
];

function renderRoute(
  permissions: readonly { code: string; scope: 'OWN' | 'GLOBAL' }[],
  options: { strictMode?: boolean; page?: 'annex' | 'measurement' } = {},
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
  const annexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/cursos-semestre/$offeringId/medicion/$instrumentId/anexo-11',
    component: () => <Annex11View offeringId="co-1" instrumentId="inst-1" />,
  });
  const instrumentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/cursos-semestre/$offeringId/instrumentos',
    component: () => <div>Instrumentos</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([measurementRoute, annexRoute, instrumentsRoute]),
    history: createMemoryHistory({
      initialEntries: [
        options.page === 'measurement'
          ? '/cursos-semestre/co-1/medicion/inst-1'
          : '/cursos-semestre/co-1/medicion/inst-1/anexo-11',
      ],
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
  return render(options.strictMode ? <StrictMode>{tree}</StrictMode> : tree);
}

function createDetail(status: 'IN_PROGRESS' | 'REVIEWED') {
  return {
    courseOffering: { id: 'co-1', courseName: 'Programación', semesterCode: '2026-I' },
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
      status,
      createdAt: '2026-12-08T10:00:00.000Z',
    },
    threshold: 14,
    records: [],
  };
}

function createAnnex(overrides: { indirect?: { percentage: number } | null } = {}) {
  return {
    measurement: { id: 'meas-1', status: 'REVIEWED' as const },
    general: {
      attributeName: 'Análisis de problemas',
      courseName: 'Programación',
      cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
      evidence: 'Rúbrica Proyecto',
      teacherName: null,
      semesterCode: '2026-I',
    },
    threshold: 14,
    goal: 70,
    indicators: [
      {
        indicatorId: 'ind-1',
        code: 'ID01',
        achievedCount: 15,
        notAchievedCount: 5,
        evaluatedCount: 20,
        percentage: 75,
      },
      {
        indicatorId: 'ind-2',
        code: 'ID02',
        achievedCount: 0,
        notAchievedCount: 0,
        evaluatedCount: 0,
        percentage: null,
      },
    ],
    indirect: overrides.indirect ?? null,
    students: [
      {
        number: 1,
        studentId: 'st-1',
        code: '2026001',
        fullName: 'Ana Prueba Uno',
        status: 'EVALUATED' as const,
        notEvaluatedReason: null,
        comment: null,
        scores: [
          { indicatorId: 'ind-1', normalizedScore: 17.5, achieved: true },
          { indicatorId: 'ind-2', normalizedScore: null, achieved: null },
        ],
      },
      {
        number: 2,
        studentId: 'st-2',
        code: '2026002',
        fullName: 'Beto Prueba Dos',
        status: 'NOT_EVALUATED' as const,
        notEvaluatedReason: 'DID_NOT_SUBMIT' as const,
        comment: null,
        scores: [],
      },
    ],
  };
}

function useMeasurement(status: 'IN_PROGRESS' | 'REVIEWED') {
  server.use(
    http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
      HttpResponse.json(createDetail(status)),
    ),
  );
}

describe('Annex11View (HU-060, T-060-17)', () => {
  it('shows the indicators, the student records and the missing indirect measurement', async () => {
    useMeasurement('REVIEWED');
    server.use(http.get('*/measurements/meas-1/annex-11', () => HttpResponse.json(createAnnex())));

    renderRoute(VIEW_PERMISSIONS);

    expect(await screen.findByText('Resultados por indicador')).toBeInTheDocument();
    expect(screen.getByText('ID01', { selector: 'td' })).toBeInTheDocument();
    expect(screen.getByText('75 %')).toBeInTheDocument();
    expect(screen.getByText('Sin medición indirecta registrada')).toBeInTheDocument();
    expect(screen.getByText('Sin docente asignado')).toBeInTheDocument();
    expect(screen.getByText('Ana Prueba Uno')).toBeInTheDocument();
    expect(screen.getByText('17.5')).toBeInTheDocument();
    expect(screen.getByText('Beto Prueba Dos')).toBeInTheDocument();
    expect(screen.getByText('No evaluado')).toBeInTheDocument();
    expect(screen.getByText('Sin evaluados')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descargar PDF/i })).not.toBeInTheDocument();
  });

  it('shows the indirect measurement when it exists', async () => {
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () =>
        HttpResponse.json(createAnnex({ indirect: { percentage: 82.5 } })),
      ),
    );

    renderRoute(VIEW_PERMISSIONS);

    expect(await screen.findByText('82.5 %')).toBeInTheDocument();
    expect(screen.queryByText('Sin medición indirecta registrada')).not.toBeInTheDocument();
  });

  it('sends a single annex request under StrictMode', async () => {
    let annexCalls = 0;
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () => {
        annexCalls += 1;
        return HttpResponse.json(createAnnex());
      }),
    );

    renderRoute(VIEW_PERMISSIONS, { strictMode: true });

    expect(await screen.findByText('Resultados por indicador')).toBeInTheDocument();
    expect(annexCalls).toBe(1);
  });

  it('shows the loading state while the annex is requested', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', async () => {
        await gate;
        return HttpResponse.json(createAnnex());
      }),
    );

    renderRoute(VIEW_PERMISSIONS);

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando el Anexo 11…');
    release();
    expect(await screen.findByText('Resultados por indicador')).toBeInTheDocument();
  });

  it('shows the empty state when the measurement has no indicators', async () => {
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () =>
        HttpResponse.json({ ...createAnnex(), indicators: [], students: [] }),
      ),
    );

    renderRoute(VIEW_PERMISSIONS);

    expect(await screen.findByText('La medición no tiene indicadores')).toBeInTheDocument();
  });

  it('explains that the annex is not available when the measurement is not reviewed', async () => {
    useMeasurement('IN_PROGRESS');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'La medición aún no está revisada.' } },
          { status: 409 },
        ),
      ),
    );

    renderRoute(VIEW_PERMISSIONS);

    expect(await screen.findByText('El Anexo 11 aún no está disponible')).toBeInTheDocument();
  });

  it('shows an error with retry when the request fails', async () => {
    const user = userEvent.setup();
    let fail = true;
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () =>
        fail
          ? HttpResponse.json(
              { error: { code: 'FORBIDDEN', message: 'Sin acceso al curso.' } },
              { status: 403 },
            )
          : HttpResponse.json(createAnnex()),
      ),
    );

    renderRoute(VIEW_PERMISSIONS);

    expect(await screen.findByText('No se pudo cargar el Anexo 11')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: /Reintentar/i }));
    expect(await screen.findByText('Resultados por indicador')).toBeInTheDocument();
  });

  it('downloads the pdf once and disables the button while it is generated', async () => {
    const user = userEvent.setup();
    let pdfCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () => HttpResponse.json(createAnnex())),
      http.get('*/measurements/meas-1/annex-11/pdf', async () => {
        pdfCalls += 1;
        await gate;
        return new HttpResponse('%PDF-1.4', {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="anexo-11.pdf"',
          },
        });
      }),
    );

    renderRoute(DOWNLOAD_PERMISSIONS);

    const button = await screen.findByRole('button', { name: /Descargar PDF/i });
    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveTextContent('Generando PDF…');
    await user.click(button);
    expect(pdfCalls).toBe(1);

    release();
    await waitFor(() => expect(button).toBeEnabled());
    await waitFor(() => expect(createObjectUrlSpy).toHaveBeenCalledTimes(1));
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it('shows the pdf error without losing the annex', async () => {
    const user = userEvent.setup();
    useMeasurement('REVIEWED');
    server.use(
      http.get('*/measurements/meas-1/annex-11', () => HttpResponse.json(createAnnex())),
      http.get('*/measurements/meas-1/annex-11/pdf', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Falta la plantilla FO-11 publicada.' } },
          { status: 409 },
        ),
      ),
    );

    renderRoute(DOWNLOAD_PERMISSIONS);

    const button = await screen.findByRole('button', { name: /Descargar PDF/i });
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent('Falta la plantilla FO-11');
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByText('Resultados por indicador')).toBeInTheDocument();
  });
});

describe('MeasurementPage link to the Anexo 11 (HU-060, T-060-10)', () => {
  it('offers the link only when the measurement is reviewed', async () => {
    useMeasurement('REVIEWED');
    const { unmount } = renderRoute(VIEW_PERMISSIONS, { page: 'measurement' });

    expect(await screen.findByRole('link', { name: /Ver Anexo 11/i })).toBeInTheDocument();
    unmount();

    useMeasurement('IN_PROGRESS');
    renderRoute(VIEW_PERMISSIONS, { page: 'measurement' });

    expect(await screen.findByText(/Medición: Rúbrica Proyecto/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ver Anexo 11/i })).not.toBeInTheDocument();
  });
});
