import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DashboardResponseDto } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { DashboardPage } from './dashboard-page';

function buildGlobalDashboard(overrides: Partial<DashboardResponseDto> = {}): DashboardResponseDto {
  return {
    scope: 'GLOBAL',
    generatedAt: '2026-12-10T15:00:00.000Z',
    semester: { code: '2026-II' },
    upcomingDays: 14,
    executionsByStatus: [
      { status: 'PLANNED', count: 1 },
      { status: 'IN_PROGRESS', count: 2 },
      { status: 'CONSOLIDATING', count: 0 },
      { status: 'PENDING_APPROVAL', count: 0 },
      { status: 'CLOSED', count: 3 },
      { status: 'VOIDED', count: 0 },
    ],
    activities: {
      overdue: 1,
      upcoming: 1,
      items: [
        {
          id: 'act-1',
          executionId: 'exec-1',
          executionName: 'Medición anual de OE 2026',
          number: 3,
          activity: 'Aplicar la encuesta a empleadores',
          responsible: 'Comité de Calidad',
          endDate: '2026-12-01',
          kind: 'OVERDUE',
        },
        {
          id: 'act-2',
          executionId: 'exec-1',
          executionName: 'Medición anual de OE 2026',
          number: 4,
          activity: 'Consolidar resultados',
          responsible: 'Comité de Calidad',
          endDate: '2026-12-15',
          kind: 'UPCOMING',
        },
      ],
    },
    surveyParticipation: [
      {
        surveyId: 'survey-1',
        title: 'Encuesta a empleadores 2026',
        status: 'PUBLISHED',
        invited: 12,
        answered: 5,
        percentage: 41.7,
      },
    ],
    attributeAchievement: [
      {
        attributeId: 'ag-1',
        code: 'AG-C01',
        name: 'Análisis de problemas',
        combinedAchievement: 72.5,
        target: 70,
        meetsTarget: true,
        incomplete: false,
      },
      {
        attributeId: 'ag-2',
        code: 'AG-C02',
        name: 'Diseño de soluciones',
        combinedAchievement: 55,
        target: 70,
        meetsTarget: false,
        incomplete: true,
      },
    ],
    improvementActionsByStatus: [
      { status: 'IDENTIFIED', count: 3 },
      { status: 'APPROVED', count: 0 },
      { status: 'IN_PROGRESS', count: 1 },
      { status: 'IMPLEMENTED', count: 0 },
      { status: 'EVALUATED', count: 0 },
    ],
    myCourses: null,
    ...overrides,
  };
}

function respondWith(dashboard: DashboardResponseDto) {
  server.use(http.get('*/dashboard', () => HttpResponse.json(dashboard)));
}

describe('DashboardPage (HU-069, T-069-12)', () => {
  it('shows a loading state while the request is held and then the dashboard', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/dashboard', async () => {
        await gate;
        return HttpResponse.json(buildGlobalDashboard());
      }),
    );

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando dashboard...');
    release();
    expect(await screen.findByRole('heading', { name: 'Ejecuciones por estado' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('renders executions by status and the overdue and upcoming activities', async () => {
    respondWith(buildGlobalDashboard());

    renderWithProviders(<DashboardPage />);

    const executions = await screen.findByRole('region', { name: 'Ejecuciones por estado' });
    expect(within(executions).getByText('En ejecución')).toBeVisible();
    expect(within(executions).getByText('Cerrado')).toBeVisible();
    expect(within(executions).getByText('Total: 6')).toBeVisible();

    const activities = screen.getByRole('region', { name: 'Actividades del cronograma' });
    expect(within(activities).getByText('Vencidas')).toBeVisible();
    expect(within(activities).getByText('Próximas')).toBeVisible();
    const row = within(activities).getByRole('row', { name: /Aplicar la encuesta a empleadores/ });
    expect(within(row).getByText('Vencida')).toBeVisible();
    expect(within(row).getByText('01/12/2026')).toBeVisible();
    expect(
      within(within(activities).getByRole('row', { name: /Consolidar resultados/ })).getByText(
        'Próxima',
      ),
    ).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('renders the survey participation and the improvement actions by status', async () => {
    respondWith(buildGlobalDashboard());

    renderWithProviders(<DashboardPage />);

    const surveys = await screen.findByRole('region', { name: 'Participación por encuesta' });
    const row = within(surveys).getByRole('row', { name: /Encuesta a empleadores 2026/ });
    expect(within(row).getByText('41.7 %')).toBeVisible();
    const actions = screen.getByRole('region', { name: 'Acciones de mejora por estado' });
    expect(within(actions).getByText('Identificada')).toBeVisible();
    expect(within(actions).getByText('Total: 4')).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('renders the achievement chart and its accessible table', async () => {
    respondWith(buildGlobalDashboard());

    renderWithProviders(<DashboardPage />);

    const section = await screen.findByRole('region', { name: 'Logro por Atributo del Graduado' });
    expect(
      within(section).getByRole('img', { name: /AG-C01: logro 72.5 %, meta 70 %/ }),
    ).toBeInTheDocument();
    const met = within(section).getByRole('row', { name: /AG-C01/ });
    expect(within(met).getByText('72.5 %')).toBeVisible();
    expect(within(met).getByText('Logrado')).toBeVisible();
    const notMet = within(section).getByRole('row', { name: /AG-C02/ });
    expect(within(notMet).getByText('No logrado')).toBeVisible();
    expect(within(notMet).getByText('(incompleto)')).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('shows only own courses and actions for a teacher', async () => {
    respondWith(
      buildGlobalDashboard({
        scope: 'OWN',
        executionsByStatus: null,
        activities: null,
        surveyParticipation: null,
        attributeAchievement: null,
        improvementActionsByStatus: [{ status: 'IDENTIFIED', count: 1 }],
        myCourses: {
          offeringCount: 2,
          measurementsByStatus: [
            { status: 'IN_PROGRESS', count: 1 },
            { status: 'SENT', count: 1 },
            { status: 'REVIEWED', count: 0 },
          ],
        },
      }),
    );

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByRole('region', { name: 'Mis cursos' })).toHaveTextContent(
      'Tienes 2 cursos asignados en el semestre 2026-II.',
    );
    expect(screen.getByRole('region', { name: 'Mis mediciones por estado' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Mis acciones de mejora' })).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Ejecuciones por estado' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Actividades del cronograma' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Participación por encuesta' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Logro por Atributo del Graduado' }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('shows empty states when there is no data', async () => {
    respondWith(
      buildGlobalDashboard({
        semester: null,
        activities: { overdue: 0, upcoming: 0, items: [] },
        surveyParticipation: [],
        attributeAchievement: [],
      }),
    );

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Sin actividades por atender')).toBeVisible();
    expect(screen.getByText('Sin encuestas publicadas')).toBeVisible();
    expect(screen.getByText('Sin resultados de AG')).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('shows an error with a retry that loads the dashboard', async () => {
    const user = userEvent.setup();
    let fail = true;
    server.use(
      http.get('*/dashboard', () =>
        fail
          ? HttpResponse.json({ message: 'Fallo interno' }, { status: 500 })
          : HttpResponse.json(buildGlobalDashboard()),
      ),
    );

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el dashboard');
    fail = false;
    await user.click(screen.getByRole('button', { name: /Reintentar/i }));

    expect(await screen.findByRole('heading', { name: 'Ejecuciones por estado' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });
});
