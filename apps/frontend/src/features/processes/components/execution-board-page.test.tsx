import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ExecutionBoardResponse } from '@sigoa/shared';
import { renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { useChangeScheduleActivityStatus } from '../hooks/use-change-schedule-activity-status';
import { ExecutionBoardPage } from './execution-board-page';

const BOARD_PERMS = [
  { code: 'ejecucion.ver', scope: 'GLOBAL' as const },
  { code: 'cronograma.ver', scope: 'GLOBAL' as const },
  { code: 'plan_assessment.ver', scope: 'GLOBAL' as const },
];

function buildBoardResponse(
  overrides: Partial<ExecutionBoardResponse> = {},
): ExecutionBoardResponse {
  return {
    execution: {
      id: 'exec-1',
      type: 'P612',
      name: 'Medición anual OE 2027',
      year: 2027,
      semesterId: null,
      semesterCode: null,
      catalogVersionId: 'cv-1',
      catalogVersionNumber: 2,
      status: 'IN_PROGRESS',
      voidReason: null,
      createdAt: '2027-01-10T10:00:00.000Z',
      updatedAt: '2027-01-15T12:00:00.000Z',
    },
    schedule: {
      total: 4,
      completed: 2,
      inProgress: 1,
      pending: 1,
      overdue: 1,
      progressPercent: 50,
    },
    sessions: {
      total: 1,
      lastSessionDate: '2027-03-10',
      items: [
        {
          id: 'sess-1',
          stakeholderType: 'EMPLOYER',
          sessionDate: '2027-03-10',
          startTime: '10:00',
          modality: 'VIRTUAL',
        },
      ],
    },
    surveys: {
      available: true,
      total: 0,
      byStatus: { DRAFT: 0, PUBLISHED: 0, CLOSED: 0 },
      responses: 0,
      items: [],
    },
    minutes: { available: false },
    results: { available: false },
    pending: [
      {
        code: 'SCHEDULE_HAS_ACTIVITY',
        label: 'El cronograma tiene al menos una actividad registrada',
        state: 'UNMET',
        target: 'SCHEDULE',
      },
      {
        code: 'SESSIONS_MINUTES_SIGNED',
        label: 'Las actas de las sesiones están firmadas',
        state: 'NOT_VERIFIABLE',
        target: 'MINUTES',
      },
      {
        code: 'RESULTS_CALCULATED',
        label: 'Los resultados del proceso han sido calculados',
        state: 'NOT_VERIFIABLE',
        target: 'RESULTS',
      },
    ],
    nextStatus: 'CONSOLIDATING',
    generatedAt: '2027-03-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('ExecutionBoardPage (HU-031, T-031-09)', () => {
  beforeEach(() => {
    server.use(http.get('*/me/permissions', () => HttpResponse.json({ permissions: BOARD_PERMS })));
  });

  it('shows the status, the schedule progress and every section', async () => {
    const user = userEvent.setup();
    const voidPermissions = [
      ...BOARD_PERMS,
      { code: 'ejecucion.anular', scope: 'GLOBAL' as const },
    ];
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: voidPermissions })),
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    expect(
      await screen.findByRole('heading', { name: 'Medición anual OE 2027' }),
    ).toBeInTheDocument();
    expect(screen.getByText('En ejecución')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pendientes' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Cronograma' }));
    const progress = screen.getByRole('progressbar', { name: /Avance del cronograma/i });
    expect(progress).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cronograma' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Sesiones' }));
    expect(screen.getByRole('heading', { name: 'Sesiones' })).toBeInTheDocument();
    expect(screen.getByText(/Empleadores/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Encuestas' }));
    expect(screen.getByRole('heading', { name: 'Encuestas' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Actas' }));
    expect(screen.getByRole('heading', { name: 'Actas' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Resultados' }));
    expect(screen.getByRole('heading', { name: 'Resultados' })).toBeInTheDocument();
  });

  it('shows unavailable sections as not available yet', async () => {
    const user = userEvent.setup();
    const voidPermissions = [
      ...BOARD_PERMS,
      { code: 'ejecucion.anular', scope: 'GLOBAL' as const },
    ];
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: voidPermissions })),
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    for (const tabName of ['Actas', 'Resultados']) {
      await user.click(await screen.findByRole('tab', { name: tabName }));
      expect(await screen.findByText('Aún no disponible')).toBeInTheDocument();
    }
  });

  it('shows surveys by status, responses and participation minimum', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/process-executions/exec-1/board', () =>
        HttpResponse.json(
          buildBoardResponse({
            surveys: {
              available: true,
              total: 2,
              byStatus: { DRAFT: 0, PUBLISHED: 1, CLOSED: 1 },
              responses: 5,
              items: [
                {
                  id: 'srv-1',
                  title: 'Encuesta a empleadores',
                  status: 'CLOSED',
                  answered: 4,
                  minRequired: 3,
                  minimumReached: true,
                },
                {
                  id: 'srv-2',
                  title: 'Encuesta a graduados',
                  status: 'PUBLISHED',
                  answered: 1,
                  minRequired: 3,
                  minimumReached: false,
                },
              ],
            },
          }),
        ),
      ),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });
    await user.click(await screen.findByRole('tab', { name: 'Encuestas' }));

    expect(screen.getByRole('list', { name: 'Encuestas por estado' })).toBeInTheDocument();
    expect(screen.getByText('Encuesta a empleadores')).toBeInTheDocument();
    expect(screen.getByText(/4 de 3 respuestas mínimas · Mínimo alcanzado/)).toBeInTheDocument();
    expect(screen.getByText(/1 de 3 respuestas mínimas · Mínimo no alcanzado/)).toBeInTheDocument();
    expect(screen.queryByText('Aún no disponible')).not.toBeInTheDocument();
  });

  it('shows the empty state without surveys', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });
    await user.click(await screen.findByRole('tab', { name: 'Encuestas' }));

    expect(screen.getByText(/Aún no hay encuestas/)).toBeInTheDocument();
  });

  it('links each pending item to its section', async () => {
    const voidPermissions = [
      ...BOARD_PERMS,
      { code: 'ejecucion.anular', scope: 'GLOBAL' as const },
    ];
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: voidPermissions })),
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    const scheduleLink = await screen.findByRole('link', { name: /Ir al cronograma/i });
    expect(scheduleLink).toHaveAttribute('href', '/cronograma/exec-1');

    const sessionsLinks = screen.getAllByRole('link', { name: /Ir a sesiones/i });
    expect(sessionsLinks.some((el) => el.getAttribute('href') === '/sesiones')).toBe(true);

    expect(screen.getByText('Sin pantalla disponible todavía')).toBeInTheDocument();
  });

  it('shows the empty state when nothing is pending', async () => {
    server.use(
      http.get('*/process-executions/exec-1/board', () =>
        HttpResponse.json(buildBoardResponse({ pending: [], nextStatus: null })),
      ),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    expect(
      await screen.findByText('No hay pendientes: la ejecución cumple todo lo requerido'),
    ).toBeInTheDocument();
  });

  it('shows the loading state', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/process-executions/exec-1/board', async () => {
        await gate;
        return HttpResponse.json(buildBoardResponse());
      }),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    expect(await screen.findByRole('status')).toHaveTextContent(
      /Cargando tablero de la ejecución/i,
    );

    release();
    expect(
      await screen.findByRole('heading', { name: 'Medición anual OE 2027' }),
    ).toBeInTheDocument();
  });

  it('shows an error with a retry button', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    server.use(
      http.get('*/process-executions/exec-1/board', () => {
        if (shouldFail) {
          return HttpResponse.json(
            { error: { code: 'INTERNAL_ERROR', message: 'Error interno' } },
            { status: 500 },
          );
        }
        return HttpResponse.json(buildBoardResponse());
      }),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    expect(await screen.findByText('No se pudo cargar el tablero')).toBeInTheDocument();
    const retryButton = screen.getByRole('button', { name: /Reintentar/i });

    shouldFail = false;
    await user.click(retryButton);

    expect(
      await screen.findByRole('heading', { name: 'Medición anual OE 2027' }),
    ).toBeInTheDocument();
  });

  it('shows the not found message', async () => {
    server.use(
      http.get('*/process-executions/missing-id/board', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'Ejecución no encontrada' } },
          { status: 404 },
        ),
      ),
    );

    renderWithProviders(<ExecutionBoardPage executionId="missing-id" />, {
      permissions: BOARD_PERMS,
    });

    expect(await screen.findByText('No se encontró la ejecución solicitada.')).toBeInTheDocument();
  });

  it('offers void from the board and shows the reason when voided', async () => {
    const user = userEvent.setup();
    let voided = false;
    const voidReason = 'Ejecución duplicada por error de registro';

    const voidPermissions = [
      ...BOARD_PERMS,
      { code: 'ejecucion.anular', scope: 'GLOBAL' as const },
    ];
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: voidPermissions })),
      http.get('*/process-executions/exec-1/board', () => {
        const base = buildBoardResponse();
        return HttpResponse.json({
          ...base,
          execution: {
            ...base.execution,
            status: voided ? 'VOIDED' : 'IN_PROGRESS',
            voidReason: voided ? voidReason : null,
          },
        });
      }),
      http.post('*/process-executions/exec-1/void', () => {
        voided = true;
        return HttpResponse.json({
          executionId: 'exec-1',
          previousStatus: 'IN_PROGRESS',
          status: 'VOIDED',
          voidReason,
          updatedAt: '2027-01-16T10:00:00.000Z',
        });
      }),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, {
      permissions: [...BOARD_PERMS, { code: 'ejecucion.anular', scope: 'GLOBAL' as const }],
    });

    const voidButton = await screen.findByRole('button', { name: /Anular ejecución/i });
    await user.click(voidButton);

    await user.type(screen.getByLabelText(/Motivo de anulación/i), voidReason);
    await user.click(screen.getByRole('button', { name: /Confirmar anulación/i }));

    expect(await screen.findByText(`Motivo de anulación: ${voidReason}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Anular ejecución/i })).not.toBeInTheDocument();
  });

  it('sends a single void request on double click', async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const voidReason = 'Ejecución duplicada por error de registro';

    const voidPermissions = [
      ...BOARD_PERMS,
      { code: 'ejecucion.anular', scope: 'GLOBAL' as const },
    ];
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: voidPermissions })),
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
      http.post('*/process-executions/exec-1/void', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json({
          executionId: 'exec-1',
          previousStatus: 'IN_PROGRESS',
          status: 'VOIDED',
          voidReason,
          updatedAt: '2027-01-16T10:00:00.000Z',
        });
      }),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, {
      permissions: [...BOARD_PERMS, { code: 'ejecucion.anular', scope: 'GLOBAL' as const }],
    });

    await user.click(await screen.findByRole('button', { name: /Anular ejecución/i }));
    await user.type(screen.getByLabelText(/Motivo de anulación/i), voidReason);

    const confirmBtn = screen.getByRole('button', { name: /Confirmar anulación/i });
    await user.dblClick(confirmBtn);

    expect(await screen.findByRole('button', { name: /Anulando/i })).toBeDisabled();
    expect(postCalls).toBe(1);

    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows the six tabs with the summary first', async () => {
    server.use(
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    const summaryTab = await screen.findByRole('tab', { name: 'Resumen' });
    expect(summaryTab).toHaveAttribute('aria-selected', 'true');
    for (const label of ['Cronograma', 'Sesiones', 'Encuestas', 'Actas', 'Resultados']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
  });

  it('links the schedule tab to the schedule screen', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );

    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, { permissions: BOARD_PERMS });

    await user.click(await screen.findByRole('tab', { name: 'Cronograma' }));
    const openScheduleLink = await screen.findByRole('link', { name: /Ver cronograma/i });
    expect(openScheduleLink).toHaveAttribute('href', '/cronograma/exec-1');
  });

  it('shares a single board request across tabs under React.StrictMode', async () => {
    const user = userEvent.setup();
    let boardCalls = 0;
    server.use(
      http.get('*/process-executions/exec-1/board', () => {
        boardCalls += 1;
        return HttpResponse.json(buildBoardResponse());
      }),
    );

    renderWithProviders(
      <StrictMode>
        <ExecutionBoardPage executionId="exec-1" />
      </StrictMode>,
      { permissions: BOARD_PERMS },
    );

    expect(await screen.findByRole('tab', { name: 'Resumen' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Cronograma' }));
    await user.click(screen.getByRole('tab', { name: 'Sesiones' }));
    await user.click(screen.getByRole('tab', { name: 'Resumen' }));

    expect(boardCalls).toBe(1);
  });

  it('shows the plan assessment link only for P622 with permission and hides it for other types', async () => {
    const p622Board = buildBoardResponse({
      execution: {
        ...buildBoardResponse().execution,
        type: 'P622',
      },
    });
    server.use(http.get('*/process-executions/exec-1/board', () => HttpResponse.json(p622Board)));

    const { unmount } = renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, {
      permissions: BOARD_PERMS,
    });
    const link = await screen.findByRole('link', { name: 'Plan Assessment' });
    expect(link).toHaveAttribute('href', '/plan-assessment/exec-1');
    unmount();

    server.use(
      http.get('*/process-executions/exec-1/board', () => HttpResponse.json(buildBoardResponse())),
    );
    renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, {
      permissions: BOARD_PERMS,
    });
    expect(await screen.findByRole('tab', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Plan Assessment' })).not.toBeInTheDocument();
  });

  it('refreshes schedule summary in Resumen after changing activity status', async () => {
    let boardCalls = 0;
    server.use(
      http.get('*/process-executions/exec-1/board', () => {
        boardCalls += 1;
        return HttpResponse.json(
          buildBoardResponse(
            boardCalls === 1
              ? {}
              : {
                  schedule: {
                    total: 4,
                    completed: 3,
                    inProgress: 0,
                    pending: 1,
                    overdue: 0,
                    progressPercent: 75,
                  },
                },
          ),
        );
      }),
      http.patch('*/schedule-activities/act-1/status', () =>
        HttpResponse.json({
          id: 'act-1',
          processExecutionId: 'exec-1',
          number: 1,
          activity: 'Actividad 1',
          responsible: 'Presidente',
          goal: null,
          indicator: null,
          startDate: null,
          endDate: null,
          status: 'COMPLETED',
          actualEndDate: '2027-03-10',
          isOverdue: false,
          createdAt: '2027-03-01T10:00:00.000Z',
          updatedAt: '2027-03-10T10:00:00.000Z',
        }),
      ),
    );

    const user = userEvent.setup({ delay: null });
    const { queryClient } = renderWithProviders(<ExecutionBoardPage executionId="exec-1" />, {
      permissions: BOARD_PERMS,
    });
    await user.click(await screen.findByRole('tab', { name: 'Cronograma' }));
    expect(await screen.findByText('50%')).toBeInTheDocument();

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useChangeScheduleActivityStatus('exec-1'), { wrapper });
    await result.current.mutateAsync({ activityId: 'act-1', body: { status: 'COMPLETED' } });

    expect(await screen.findByText('75%')).toBeInTheDocument();
  });
});
